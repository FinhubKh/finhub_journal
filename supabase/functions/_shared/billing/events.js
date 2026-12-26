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
      const sameOrder = !remote.reference_id || remote.reference_id === payment.id;
      if (remote.currency !== 'USD' || !sameAmount(remote.amount, payment.amount_cents) || !sameOrder) {
        log.error('billing: paid payment does not match the order', {
          payment: payment.id, cutluy: evt.cutluy_id, amount: remote.amount, currency: remote.currency,
        });
        return { done: true, error: 'mismatch' };
      }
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
 * The cron job: claim due events (each leased for LEASE_SECONDS) and run them one by one. A Retry-After from CutLuy
 * ends the run (`stopped: true`); the rows not reached are picked up again after their lease.
 */
export async function sweep(deps, limit = SWEEP_LIMIT) {
  const rows = await deps.db.claimDueEvents(limit, LEASE_SECONDS);
  let done = 0;
  for (const row of rows) {
    const outcome = await runEvent(row, deps);
    if (outcome.done) done += 1;
    if (outcome.retryAfter) return { claimed: rows.length, done, stopped: true };
  }
  return { claimed: rows.length, done };
}
