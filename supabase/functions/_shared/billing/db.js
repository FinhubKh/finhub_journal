/**
 * The billing function's database access, over a service-role supabase-js client. index.ts passes the client in, so
 * the queries (and their guards) are tested in Vitest. Every method throws on a database error.
 */
import { LEASE_SECONDS } from './events.js';

export const PAYMENT_COLUMNS =
  'id,user_id,plan_key,interval,price_cents,credit_cents,amount_cents,cutluy_id,status,qr_string,checkout_url,period_start,period_end,paid_at,applied_at,review_reason,created_at';
export const EVENT_COLUMNS = 'id,cutluy_id,event,attempts';

function must(res) {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function createBillingDb(client, now = () => new Date()) {
  const nowIso = () => now().toISOString();
  const payments = () => client.from('payments');

  /** One row per (cutluy_id, event); null when it is already stored. */
  async function storeEvent({ cutluy_id, event, body }, nextAttemptAt) {
    const rows = must(
      await client.from('payment_events')
        .upsert({ cutluy_id, event, body, next_attempt_at: nextAttemptAt }, { onConflict: 'cutluy_id,event', ignoreDuplicates: true })
        .select(EVENT_COLUMNS),
    ) ?? [];
    return rows[0] ?? null;
  }

  return {
    quote: async (userId, plan, interval) =>
      must(await client.rpc('billing_quote', { p_user: userId, p_plan: plan, p_interval: interval })),
    findReusable: async (userId, plan, interval, amountCents, sinceIso) =>
      must(
        await payments().select(PAYMENT_COLUMNS)
          .eq('user_id', userId).eq('plan_key', plan).eq('interval', interval).eq('amount_cents', amountCents)
          .in('status', ['pending', 'scanned']).not('cutluy_id', 'is', null).is('review_reason', null).gte('created_at', sinceIso)
          .order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ),
    countRecent: async (userId, sinceIso) => {
      const res = await payments().select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', sinceIso);
      must(res);
      return res.count ?? 0;
    },
    insertPayment: async (row) => must(await payments().insert(row).select(PAYMENT_COLUMNS).single()),
    updatePayment: async (id, patch) =>
      must(await payments().update({ ...patch, updated_at: nowIso() }).eq('id', id).select(PAYMENT_COLUMNS).single()),
    findPaymentByCutluyId: async (cutluyId) =>
      must(await payments().select(PAYMENT_COLUMNS).eq('cutluy_id', cutluyId).maybeSingle()),
    applyPayment: async (orderId) => must(await client.rpc('apply_payment', { p_order: orderId })),
    setStatus: async (cutluyId, status, from) => {
      must(await payments().update({ status, updated_at: nowIso() }).eq('cutluy_id', cutluyId).in('status', from));
    },
    /** Paid but not applied: a person has to look. The first reason stays. */
    markForReview: async (orderId, reason) => {
      must(
        await payments().update({ review_reason: reason, updated_at: nowIso() })
          .eq('id', orderId).is('applied_at', null).is('review_reason', null),
      );
    },
    finishEvent: async (id, patch) => {
      must(await client.from('payment_events').update(patch).eq('id', id).is('processed_at', null));
    },
    claimDueEvents: async (limit, leaseSeconds) =>
      must(await client.rpc('claim_payment_events', { p_limit: limit, p_lease_seconds: leaseSeconds })) ?? [],
    claimOpenPayments: async (limit, minGapSeconds) =>
      must(await client.rpc('claim_open_payments', { p_limit: limit, p_min_gap_seconds: minGapSeconds })) ?? [],
    /**
     * A completed event closed because CutLuy said expired or failed, and now there is news of a payment: make it due
     * again. Rows closed for any other reason (applied, mismatch, gave up) never match. Null when nothing matched.
     */
    reopenEvent: async (cutluyId) => {
      const rows = must(
        await client.from('payment_events')
          .update({ processed_at: null, next_attempt_at: nowIso(), attempts: 0, last_error: 'reopened' })
          .eq('cutluy_id', cutluyId).eq('event', 'payment.completed')
          .not('processed_at', 'is', null).in('last_error', ['remote_expired', 'remote_failed'])
          .select(EVENT_COLUMNS),
      ) ?? [];
      return rows[0] ?? null;
    },
    // Stored with a lease, so the sweep leaves it to the webhook's background job unless that job dies.
    saveEvent: (evt) => storeEvent(evt, new Date(now().getTime() + LEASE_SECONDS * 1000).toISOString()),
    // Due at once: the next sweep applies it.
    queueEvent: (evt) => storeEvent(evt, nowIso()),
  };
}
