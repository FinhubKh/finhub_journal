/**
 * A stored webhook event becomes database changes here. Only `payment.completed` grants a plan, and only after
 * CutLuy itself says the payment is paid, in USD, for our amount and order. Other events only move the status the
 * popup shows; a paid payment never moves back. Failures retry with backoff (or CutLuy's Retry-After) through the
 * sweep, up to MAX_ATTEMPTS
 * (with the one-hour cap, about a day of retries), then give up with an error log.
 */
import { sameAmount } from './cutluy.js';

export const EVENT_TYPES = Object.freeze(['payment.completed', 'payment.scanned', 'payment.expired', 'payment.failed']);
export const MAX_ATTEMPTS = 30;
export const LEASE_SECONDS = 120;
export const SWEEP_LIMIT = 20;
export const RECONCILE_LIMIT = 10;
export const RECONCILE_MIN_AGE_MS = 2 * 60_000;
export const RECONCILE_MAX_AGE_MS = 24 * 3600_000;

/** The CutLuy payment id in a webhook body (its exact shape is confirmed at rollout; GET confirms the rest). */
export function eventPaymentId(body) {
  const id = body?.data?.id ?? body?.data?.payment?.id ?? body?.payment?.id ?? body?.id ?? null;
  return typeof id === 'string' && id.trim() ? id.trim() : null;
}

export function backoffSeconds(attempts, retryAfter = null) {
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter;
  return Math.min(60 * 2 ** Math.max(0, attempts - 1), 3600);
}

/** `{ done: true }` when there is nothing more to do; `{ done: false, error, retryAfter? }` to try again later. */
export async function processEvent(evt, deps) {
  const { db, cutluy, log } = deps;
  switch (evt.event) {
    case 'payment.completed': {
      const payment = await db.findPaymentByCutluyId(evt.cutluy_id);
      if (!payment) return { done: false, error: 'unknown_payment' };
      if (payment.applied_at) return { done: true };
      const remote = await cutluy.getPayment(evt.cutluy_id);
      if (remote?.status !== 'paid') return { done: false, error: `not_paid_yet:${remote?.status ?? 'unknown'}` };
      // CutLuy documents reference_id on create only. Without it, the GET by our stored cutluy_id is the match,
      // backed by the user in our metadata when that comes back.
      const hasReference = remote.reference_id != null;
      const userId = remote.metadata?.user_id;
      const sameOrder = hasReference ? remote.reference_id === payment.id : userId == null || userId === payment.user_id;
      if (remote.currency !== 'USD' || !sameAmount(remote.amount, payment.amount_cents) || !sameOrder) {
        log.error('billing: paid payment does not match the order', {
          payment: payment.id, cutluy: evt.cutluy_id, amount: remote.amount, currency: remote.currency, reference: remote.reference_id ?? null,
        });
        return { done: true, error: 'mismatch' };
      }
      if (!hasReference) log.info('billing: CutLuy reply had no reference_id; matched by payment id', { payment: payment.id });
      const periodEnd = await db.applyPayment(payment.id);
      if (periodEnd === null) {
        log.error('billing: paid but not applied (a lower plan, or an upgrade credit already used); review and refund by hand', { payment: payment.id });
      } else {
        log.info('billing: plan applied', { payment: payment.id, plan: payment.plan_key, until: periodEnd });
      }
      return { done: true };
    }
    case 'payment.scanned':
      await db.setStatus(evt.cutluy_id, 'scanned', ['pending']);
      return { done: true };
    case 'payment.expired':
      await db.setStatus(evt.cutluy_id, 'expired', ['pending', 'scanned']);
      return { done: true };
    case 'payment.failed':
      await db.setStatus(evt.cutluy_id, 'failed', ['pending', 'scanned']);
      return { done: true };
    default:
      return { done: true };
  }
}

/** Process one event and record the outcome on its row (processed, or the next attempt). Never throws for a failed event. */
export async function runEvent(row, deps) {
  let outcome;
  try {
    outcome = await processEvent(row, deps);
  } catch (err) {
    outcome = { done: false, error: String(err?.code || err?.message || err), retryAfter: err?.retryAfter ?? null };
  }
  const attempts = (row.attempts ?? 0) + 1;
  const now = deps.now();
  if (outcome.done) {
    await deps.db.finishEvent(row.id, { processed_at: now.toISOString(), attempts, last_error: outcome.error ?? null });
  } else if (attempts >= MAX_ATTEMPTS) {
    deps.log.error('billing: gave up on a webhook event', { event: row.id, cutluy: row.cutluy_id, type: row.event, error: outcome.error });
    await deps.db.finishEvent(row.id, { processed_at: now.toISOString(), attempts, last_error: `gave_up: ${outcome.error}` });
  } else {
    const next = new Date(now.getTime() + backoffSeconds(attempts, outcome.retryAfter) * 1000).toISOString();
    await deps.db.finishEvent(row.id, { attempts, last_error: outcome.error, next_attempt_at: next });
  }
  return outcome;
}

/**
 * A webhook that never arrives must not leave a paid QR without its plan: ask CutLuy about open payments between
 * RECONCILE_MIN_AGE_MS and RECONCILE_MAX_AGE_MS old. A paid one gets a `payment.completed` event, due at once and
 * stored once like a delivery, so the next sweep applies it through processEvent with all its checks. Every payment
 * checked and still open gets a new updated_at, so the least recently checked come first and none is starved.
 */
async function reconcile(deps) {
  const { db, cutluy, log } = deps;
  const nowMs = deps.now().getTime();
  const rows = await db.listUnsettled(
    new Date(nowMs - RECONCILE_MAX_AGE_MS).toISOString(),
    new Date(nowMs - RECONCILE_MIN_AGE_MS).toISOString(),
    RECONCILE_LIMIT,
  );
  let reconciled = 0;
  for (const payment of rows) {
    let closed = false;
    try {
      const status = (await cutluy.getPayment(payment.cutluy_id))?.status;
      if (status === 'paid') {
        const queued = await db.queueEvent({ cutluy_id: payment.cutluy_id, event: 'payment.completed', body: { source: 'reconcile' } });
        if (queued) reconciled += 1;
      } else if (status === 'expired' || status === 'failed') {
        await db.setStatus(payment.cutluy_id, status, ['pending', 'scanned']);
        reconciled += 1;
        closed = true;
      }
    } catch (err) {
      if (err?.status === 429) return { reconciled, stopped: true };
      log.warn('billing: could not reconcile a payment', { payment: payment.id, code: String(err?.code || err?.message || err) });
    }
    if (closed) continue;
    try {
      await db.touchPayment(payment.cutluy_id);
    } catch (err) {
      log.warn('billing: could not mark a payment as checked', { payment: payment.id, code: String(err?.code || err?.message || err) });
    }
  }
  return { reconciled };
}

/**
 * The cron job: claim due events (each leased for LEASE_SECONDS) and run them one by one, then reconcile. A
 * Retry-After from CutLuy ends the run (`stopped: true`); the rows not reached are picked up again after their lease.
 */
export async function sweep(deps, limit = SWEEP_LIMIT) {
  const rows = await deps.db.claimDueEvents(limit, LEASE_SECONDS);
  let done = 0;
  for (const row of rows) {
    const outcome = await runEvent(row, deps);
    if (outcome.done) done += 1;
    if (outcome.retryAfter) return { claimed: rows.length, done, reconciled: 0, stopped: true };
  }
  return { claimed: rows.length, done, ...(await reconcile(deps)) };
}
