// ============================================================
// FinhubKH — billing Edge Function (CutLuy KHQR payments). Spec: docs/specs/2026-12-20-tier-payments-cutluy.md
// Logic: ../_shared/billing/*.js (unit tested in Vitest; database access in db.js). This file wires them together.
//   POST /billing/checkout  user JWT: start (or reuse) a payment for a plan
//   POST /billing/webhook   CutLuy (X-CutLuy-Signature): store the event, answer 200, process in the background
//   POST /billing/sweep     pg_cron, x-sync-secret = BILLING_SYNC_SECRET: retry unprocessed events, reconcile open payments
// Deploy with --no-verify-jwt: CutLuy's webhook carries no Supabase JWT; each route does its own auth.
// ============================================================
// deno-lint-ignore-file no-explicit-any

import { requireUser, serviceClient } from '../_shared/auth.ts';
import { corsHeadersFor, jsonResponse } from '../_shared/cors.ts';
import { createCutluyClient, DEFAULT_BASE_URL } from '../_shared/billing/cutluy.js';
import { createBillingDb } from '../_shared/billing/db.js';
import { runEvent } from '../_shared/billing/events.js';
import { handleBillingRequest } from '../_shared/billing/routes.js';

const db = createBillingDb(serviceClient());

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
  db,
  saveEvent: db.saveEvent,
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
