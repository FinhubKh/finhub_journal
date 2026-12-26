// ============================================================
// FinhubKH — billing Edge Function (CutLuy KHQR payments). Spec: docs/specs/2026-12-20-tier-payments-cutluy.md
// Logic: ../_shared/billing/*.js (unit tested in Vitest). This file wires Supabase and CutLuy in.
//   POST /billing/checkout  user JWT: start (or reuse) a payment for a plan
//   POST /billing/webhook   CutLuy (X-CutLuy-Signature): store the event, answer 200, process in the background
//   POST /billing/sweep     pg_cron, x-sync-secret = BILLING_SYNC_SECRET: retry unprocessed events, reconcile open payments
// Deploy with --no-verify-jwt: CutLuy's webhook carries no Supabase JWT; each route does its own auth.
// ============================================================
// deno-lint-ignore-file no-explicit-any

import { requireUser, serviceClient } from '../_shared/auth.ts';
import { corsHeadersFor, jsonResponse } from '../_shared/cors.ts';
import { createCutluyClient, DEFAULT_BASE_URL } from '../_shared/billing/cutluy.js';
import { LEASE_SECONDS, runEvent } from '../_shared/billing/events.js';
import { handleBillingRequest } from '../_shared/billing/routes.js';

const PAYMENT_COLUMNS =
  'id,user_id,plan_key,interval,price_cents,credit_cents,amount_cents,cutluy_id,status,qr_string,checkout_url,period_start,period_end,paid_at,applied_at,created_at';
const EVENT_COLUMNS = 'id,cutluy_id,event,attempts';

const db = serviceClient();

function must(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const nowIso = () => new Date().toISOString();

/** One row per (cutluy_id, event); returns null when it is already stored. */
async function storeEvent({ cutluy_id, event, body }: any, nextAttemptAt: string) {
  const rows = must(
    await db.from('payment_events')
      .upsert({ cutluy_id, event, body, next_attempt_at: nextAttemptAt }, { onConflict: 'cutluy_id,event', ignoreDuplicates: true })
      .select(EVENT_COLUMNS),
  ) ?? [];
  return rows[0] ?? null;
}

const deps: any = {
  enabled: Deno.env.get('BILLING_ENABLED') === 'true',
  secret: Deno.env.get('CUTLUY_WEBHOOK_SECRET') ?? '',
  syncSecret: Deno.env.get('BILLING_SYNC_SECRET') ?? '',
  cutluy: createCutluyClient({
    apiKey: Deno.env.get('CUTLUY_API_KEY') ?? '',
    baseUrl: Deno.env.get('CUTLUY_BASE_URL') || DEFAULT_BASE_URL,
  }),
  now: () => new Date(),
  nowSeconds: () => Math.floor(Date.now() / 1000),
  newId: () => crypto.randomUUID(),
  log: console,
  getUser: async (req: Request) => {
    try {
      return await requireUser(req);
    } catch (err) {
      if (err instanceof Response) return null;
      throw err;
    }
  },
  db: {
    quote: async (userId: string, plan: string, interval: string) =>
      must(await db.rpc('billing_quote', { p_user: userId, p_plan: plan, p_interval: interval })),
    findReusable: async (userId: string, plan: string, interval: string, amountCents: number, sinceIso: string) =>
      must(
        await db.from('payments').select(PAYMENT_COLUMNS)
          .eq('user_id', userId).eq('plan_key', plan).eq('interval', interval).eq('amount_cents', amountCents)
          .in('status', ['pending', 'scanned']).not('cutluy_id', 'is', null).gte('created_at', sinceIso)
          .order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ),
    countRecent: async (userId: string, sinceIso: string) => {
      const { count, error } = await db.from('payments').select('id', { count: 'exact', head: true })
        .eq('user_id', userId).gte('created_at', sinceIso);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    insertPayment: async (row: any) => must(await db.from('payments').insert(row).select(PAYMENT_COLUMNS).single()),
    updatePayment: async (id: string, patch: any) =>
      must(await db.from('payments').update({ ...patch, updated_at: nowIso() }).eq('id', id).select(PAYMENT_COLUMNS).single()),
    findPaymentByCutluyId: async (cutluyId: string) =>
      must(await db.from('payments').select(PAYMENT_COLUMNS).eq('cutluy_id', cutluyId).maybeSingle()),
    applyPayment: async (orderId: string) => must(await db.rpc('apply_payment', { p_order: orderId })),
    setStatus: async (cutluyId: string, status: string, from: string[]) => {
      must(await db.from('payments').update({ status, updated_at: nowIso() }).eq('cutluy_id', cutluyId).in('status', from));
    },
    finishEvent: async (id: number, patch: any) => {
      must(await db.from('payment_events').update(patch).eq('id', id));
    },
    claimDueEvents: async (limit: number, leaseSeconds: number) => {
      const now = nowIso();
      const due = must(
        await db.from('payment_events').select('id').is('processed_at', null).lte('next_attempt_at', now)
          .order('next_attempt_at', { ascending: true }).limit(limit),
      ) ?? [];
      const lease = new Date(Date.now() + leaseSeconds * 1000).toISOString();
      const claimed: any[] = [];
      for (const { id } of due) {
        // Only one worker wins each row: the update matches only while it is still due.
        const rows = must(
          await db.from('payment_events').update({ next_attempt_at: lease })
            .eq('id', id).is('processed_at', null).lte('next_attempt_at', now).select(EVENT_COLUMNS),
        ) ?? [];
        if (rows[0]) claimed.push(rows[0]);
      }
      return claimed;
    },
    listUnsettled: async (fromIso: string, toIso: string, limit: number) =>
      must(
        await db.from('payments').select('id,cutluy_id')
          .in('status', ['pending', 'scanned']).not('cutluy_id', 'is', null)
          .gte('created_at', fromIso).lte('created_at', toIso)
          .order('updated_at', { ascending: true }).limit(limit),
      ) ?? [],
    touchPayment: async (cutluyId: string) => {
      must(await db.from('payments').update({ updated_at: nowIso() }).eq('cutluy_id', cutluyId).in('status', ['pending', 'scanned']));
    },
    // Due at once (no lease): the next sweep applies it.
    queueEvent: (evt: any) => storeEvent(evt, nowIso()),
  },
  // Stored with a lease, so the sweep leaves it to the background job unless that job dies.
  saveEvent: (evt: any) => storeEvent(evt, new Date(Date.now() + LEASE_SECONDS * 1000).toISOString()),
};
deps.runEvent = (row: any) => runEvent(row, deps);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  try {
    const result: any = await handleBillingRequest(req, deps);
    if (result.background) {
      const job = result.background.catch((err: any) =>
        console.error('billing: background event failed', { message: err?.message || String(err) }));
      (globalThis as any).EdgeRuntime?.waitUntil?.(job);
    }
    return jsonResponse(result.body, result.status, req);
  } catch (err) {
    console.error('billing: unhandled error', { message: (err as Error)?.message || String(err) });
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }
});
