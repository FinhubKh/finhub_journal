/**
 * POST /billing/webhook. The raw body is read first and verified before anything parses it; the event is stored
 * once (a repeat delivery is answered and skipped), the answer goes back at once, and the real work runs in the
 * background (`background`, handed to EdgeRuntime.waitUntil by index.ts; the sweep retries anything it misses).
 * The event name is the first known one of the signed body's `event`, its `type`, then the X-CutLuy-Event header
 * (which is not signed, so it comes last).
 * A repeated payment.completed reopens an event that was closed as expired or failed; the sweep then runs it.
 * A signed body we cannot use is logged and answered 200: redelivering the same bytes would not help.
 */
import { EVENT_TYPES, eventPaymentId } from './events.js';
import { verifySignature } from './signature.js';

export async function handleWebhook(req, deps) {
  const raw = await req.text();
  const check = await verifySignature({
    header: req.headers.get('X-CutLuy-Signature'),
    rawBody: raw,
    secret: deps.secret,
    nowSeconds: deps.nowSeconds(),
  });
  if (!check.ok) {
    deps.log.warn('billing: webhook signature rejected', { reason: check.reason });
    return { status: 401, body: { error: 'bad_signature' } };
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    deps.log.error('billing: webhook body is not JSON');
    return { status: 200, body: { ok: false, ignored: true } };
  }
  const event = [body?.event, body?.type, req.headers.get('X-CutLuy-Event')].find((name) => EVENT_TYPES.includes(name));
  if (!event) return { status: 200, body: { ok: true, ignored: true } };

  const cutluyId = eventPaymentId(body);
  if (!cutluyId) {
    deps.log.error('billing: webhook without a payment id', { event });
    return { status: 200, body: { ok: false, ignored: true } };
  }

  const row = await deps.saveEvent({ cutluy_id: cutluyId, event, body });
  if (!row) {
    if (event === 'payment.completed' && (await deps.db.reopenEvent(cutluyId))) return { status: 200, body: { ok: true, reopened: true } };
    return { status: 200, body: { ok: true, duplicate: true } };
  }
  return { status: 200, body: { ok: true }, background: deps.runEvent(row) };
}
