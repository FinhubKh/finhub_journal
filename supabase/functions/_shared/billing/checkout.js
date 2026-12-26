/**
 * POST /billing/checkout { plan, interval }: the price comes from the database (billing_quote), never the browser.
 * An open QR for the same plan, interval and amount from the last REUSE_MINUTES is returned again; otherwise at
 * most CHECKOUT_LIMIT new QRs per user per window. The payments row is written before CutLuy is called, so its id
 * can be the idempotency key and the webhook can always find it.
 */
import { checkoutFailure, sameAmount } from './cutluy.js';

export const CHECKOUT_LIMIT = 5;
export const WINDOW_MINUTES = 10;
export const REUSE_MINUTES = 10;
const INTERVALS = new Set(['month', 'year']);

async function readJson(req) {
  try {
    return (await req.json()) || {};
  } catch {
    return {};
  }
}

const safeUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);

/** What the browser gets back: no user id, no CutLuy id. */
export function publicPayment(row) {
  return {
    id: row.id,
    plan: row.plan_key,
    interval: row.interval,
    price_cents: row.price_cents,
    credit_cents: row.credit_cents,
    amount_cents: row.amount_cents,
    status: row.status,
    qr_string: row.qr_string ?? null,
    checkout_url: safeUrl(row.checkout_url),
    period_end: row.period_end ?? null,
  };
}

/** Best effort: the user still gets the mapped CutLuy error when this write fails. */
async function markFailed(deps, id) {
  try {
    await deps.db.updatePayment(id, { status: 'failed' });
  } catch (err) {
    deps.log.warn('billing: could not mark the payment failed', { payment: id, code: String(err?.code || err?.message || err) });
  }
}

export async function handleCheckout(req, deps) {
  if (!deps.enabled) return { status: 503, body: { error: 'billing_off' } };
  const user = await deps.getUser(req);
  if (!user) return { status: 401, body: { error: 'Unauthorized' } };

  const { plan, interval } = await readJson(req);
  if (typeof plan !== 'string' || !plan || !INTERVALS.has(interval)) return { status: 400, body: { error: 'bad_request' } };

  const quote = await deps.db.quote(user.id, plan, interval);
  if (!quote?.ok) {
    // Pass the refusal through as { error: reason, ...details } (details: current_plan, current_period_end).
    const details = { ...(quote || {}) };
    const reason = details.reason || 'unknown_plan';
    delete details.ok;
    delete details.reason;
    return { status: 409, body: { error: reason, ...details } };
  }

  const nowMs = deps.now().getTime();
  const reuseSince = new Date(nowMs - REUSE_MINUTES * 60_000).toISOString();
  const open = await deps.db.findReusable(user.id, plan, interval, quote.amount_cents, reuseSince);
  if (open) return { status: 200, body: { payment: publicPayment(open) } };

  const windowSince = new Date(nowMs - WINDOW_MINUTES * 60_000).toISOString();
  if ((await deps.db.countRecent(user.id, windowSince)) >= CHECKOUT_LIMIT) return { status: 429, body: { error: 'too_many' } };

  const id = deps.newId();
  await deps.db.insertPayment({
    id,
    user_id: user.id,
    plan_key: plan,
    interval,
    price_cents: quote.price_cents,
    credit_cents: quote.credit_cents,
    amount_cents: quote.amount_cents,
    // The plan the credit was computed against: apply_payment refuses the credit if the plan changed since.
    credit_from_plan: quote.credit_cents > 0 ? quote.current_plan : null,
    status: 'pending',
  });

  let created;
  try {
    created = await deps.cutluy.createPayment({
      amountCents: quote.amount_cents,
      referenceId: id,
      idempotencyKey: id,
      metadata: { user_id: user.id, plan, interval },
    });
  } catch (err) {
    await markFailed(deps, id);
    const failure = checkoutFailure(err);
    const details = { status: err?.status ?? 0, code: err?.code ?? 'unknown' };
    let message = 'billing: CutLuy refused a payment';
    if (details.status === 402) message = 'billing: CutLuy quota used up';
    else if (failure.level === 'error') message = 'billing: CutLuy configuration problem (key or account)';
    deps.log[failure.level](message, details);
    return { status: failure.status, body: failure.body };
  }

  // A 2xx without these leaves nothing to show the user or to match a webhook against.
  if (typeof created?.id !== 'string' || !created.id || typeof created.qr_string !== 'string' || !created.qr_string) {
    await markFailed(deps, id);
    deps.log.error('billing: CutLuy reply had no payment id or QR');
    return { status: 502, body: { error: 'provider_unreachable' } };
  }

  // Never show a QR asking for something other than what was quoted. CutLuy may leave these fields out.
  const wrongCurrency = created.currency != null && created.currency !== 'USD';
  const wrongAmount = created.amount != null && !sameAmount(created.amount, quote.amount_cents);
  if (wrongCurrency || wrongAmount) {
    await markFailed(deps, id);
    deps.log.error('billing: CutLuy create reply had the wrong amount or currency', {
      currency: created.currency ?? null, amount: created.amount ?? null,
    });
    return { status: 502, body: { error: 'provider_unreachable' } };
  }

  const saved = await deps.db.updatePayment(id, {
    cutluy_id: created.id,
    qr_string: created.qr_string,
    checkout_url: created.checkout_url,
  });
  return { status: 200, body: { payment: publicPayment(saved) } };
}
