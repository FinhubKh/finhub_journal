/**
 * A stored webhook event becomes database changes here. Only `payment.completed` grants a plan, and only after
 * CutLuy itself says the payment is paid, in USD, for our amount and order. Other events only move the status the
 * popup shows; a paid payment never moves back. Failures retry with backoff (or CutLuy's Retry-After) through the
 * sweep, up to MAX_ATTEMPTS (with the one-hour cap, about a day of retries), then give up with an error log. A
 * completed payment that cannot be applied (mismatch, or given up) is marked in review_reason for a person.
 */
import { sameAmount } from './cutluy.js';

export const EVENT_TYPES = Object.freeze(['payment.completed', 'payment.scanned', 'payment.expired', 'payment.failed']);
export const MAX_ATTEMPTS = 30;
export const LEASE_SECONDS = 120;
export const SWEEP_LIMIT = 20;
export const RECONCILE_LIMIT = 10;
export const RECONCILE_GAP_SECONDS = 60;
export const SWEEP_BUDGET_MS = 20_000;
export const EVENT_BUDGET_MS = 15_000;
export const RECONCILE_RESERVE_MS = SWEEP_BUDGET_MS - EVENT_BUDGET_MS;

const OPEN_STATUSES = Object.freeze(['pending', 'scanned']);
const PAID_NOT_APPLIED = 'billing: paid at CutLuy but not applied; review and refund by hand';
const GAVE_UP_UNCONFIRMED = `billing: completed event not applied after ${MAX_ATTEMPTS} attempts; check the payment at CutLuy`;

/** Log first, so the line is there even if the write fails (the caller then retries). */
async function flagForReview({ db, log }, message, payment, cutluyId, reason, details) {
  log.error(message, { payment: payment.id, cutluy: cutluyId, reason, ...details });
  await db.markForReview(payment.id, reason);
}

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
      if (remote?.status === 'expired' || remote?.status === 'failed') {
        await db.setStatus(evt.cutluy_id, remote.status, OPEN_STATUSES);
        // A signed "completed" that CutLuy denies is an anomaly, so log it loudly. No review_reason: that would
        // hide the payment from reconcile, which reopens this event if CutLuy later says paid.
        log.error(`billing: completed event but CutLuy says ${remote.status}`, { payment: payment.id, cutluy: evt.cutluy_id });
        return { done: true, error: `remote_${remote.status}` };
      }
      if (remote?.status !== 'paid') return { done: false, error: `not_paid_yet:${remote?.status ?? 'unknown'}` };
      // CutLuy documents reference_id on create only. Without it, the GET by our stored cutluy_id is the match,
      // backed by the user in our metadata when that comes back.
      const hasReference = remote.reference_id != null;
      const userId = remote.metadata?.user_id;
      const sameOrder = hasReference ? remote.reference_id === payment.id : userId == null || userId === payment.user_id;
      if (remote.currency !== 'USD' || !sameAmount(remote.amount, payment.amount_cents) || !sameOrder) {
        await flagForReview(deps, PAID_NOT_APPLIED, payment, evt.cutluy_id, 'mismatch', {
          amount: remote.amount, currency: remote.currency, reference: remote.reference_id ?? null,
        });
        return { done: true, error: 'mismatch' };
      }
      if (!hasReference) log.info('billing: CutLuy reply had no reference_id; matched by payment id', { payment: payment.id });
      let periodEnd;
      try {
        periodEnd = await db.applyPayment(payment.id);
      } catch (err) {
        // The money is confirmed: say so if this is the last attempt.
        return { done: false, error: String(err?.code || err?.message || err), confirmedPaid: true };
      }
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
      await db.setStatus(evt.cutluy_id, 'expired', OPEN_STATUSES);
      return { done: true };
    case 'payment.failed':
      await db.setStatus(evt.cutluy_id, 'failed', OPEN_STATUSES);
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
    if (row.event === 'payment.completed') {
      const payment = await deps.db.findPaymentByCutluyId(row.cutluy_id);
      if (payment && !payment.applied_at) {
        const message = outcome.confirmedPaid ? PAID_NOT_APPLIED : GAVE_UP_UNCONFIRMED;
        await flagForReview(deps, message, payment, row.cutluy_id, 'gave_up', { error: outcome.error });
      }
    }
    await deps.db.finishEvent(row.id, { processed_at: now.toISOString(), attempts, last_error: `gave_up: ${outcome.error}` });
  } else {
    const next = new Date(now.getTime() + backoffSeconds(attempts, outcome.retryAfter) * 1000).toISOString();
    await deps.db.finishEvent(row.id, { attempts, last_error: outcome.error, next_attempt_at: next });
  }
  return outcome;
}

/**
 * A webhook that never arrives must not leave a paid QR without its plan: ask CutLuy about the payments the database
 * hands out (open ones, and recently closed ones). A paid one gets a `payment.completed` event, due at once and
 * stored once like a delivery, so the next sweep applies it through processEvent with all its checks. Claiming
 * touches updated_at, so the least recently checked come first.
 */
async function reconcile(deps, overBudget) {
  const { db, cutluy, log } = deps;
  const rows = await db.claimOpenPayments(RECONCILE_LIMIT, RECONCILE_GAP_SECONDS);
  let reconciled = 0;
  for (const payment of rows) {
    if (overBudget()) return { reconciled, budget_hit: true };
    try {
      const status = (await cutluy.getPayment(payment.cutluy_id))?.status;
      if (status === 'paid') {
        const queued = await db.queueEvent({ cutluy_id: payment.cutluy_id, event: 'payment.completed', body: { source: 'reconcile' } });
        // Already stored: it may have been closed while CutLuy still said expired or failed.
        if (queued || (await db.reopenEvent(payment.cutluy_id))) reconciled += 1;
      } else if ((status === 'expired' || status === 'failed') && OPEN_STATUSES.includes(payment.status)) {
        await db.setStatus(payment.cutluy_id, status, OPEN_STATUSES);
        reconciled += 1;
      }
    } catch (err) {
      if (err?.status === 429) return { reconciled, stopped: true };
      log.warn('billing: could not reconcile a payment', { payment: payment.id, code: String(err?.code || err?.message || err) });
    }
  }
  return { reconciled };
}

/**
 * The cron job: claim due events (each leased for LEASE_SECONDS) and run them one by one, then reconcile. A
 * Retry-After from CutLuy ends the run (`stopped: true`). No new event starts after EVENT_BUDGET_MS, and reconcile
 * has the rest of SWEEP_BUDGET_MS, never less than RECONCILE_RESERVE_MS (`budget_hit: true` when either ran out).
 * One row failing does not stop the others; a claimed event not finished is picked up again after its lease.
 */
export async function sweep(deps, limit = SWEEP_LIMIT) {
  const nowMs = () => deps.now().getTime();
  const startedAt = nowMs();
  const rows = await deps.db.claimDueEvents(limit, LEASE_SECONDS);
  let done = 0;
  let budget = {};
  for (const row of rows) {
    if (nowMs() - startedAt >= EVENT_BUDGET_MS) {
      budget = { budget_hit: true };
      break;
    }
    try {
      const outcome = await runEvent(row, deps);
      if (outcome.done) done += 1;
      if (outcome.retryAfter) return { claimed: rows.length, done, reconciled: 0, stopped: true };
    } catch (err) {
      deps.log.warn('billing: could not run a webhook event', { event: row.id, error: String(err?.message || err) });
    }
  }
  const deadline = Math.max(startedAt + SWEEP_BUDGET_MS, nowMs() + RECONCILE_RESERVE_MS);
  const reconciled = await reconcile(deps, () => nowMs() >= deadline);
  return { claimed: rows.length, done, ...budget, ...reconciled };
}
