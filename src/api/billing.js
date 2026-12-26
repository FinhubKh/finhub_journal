/** Paying for a plan: the billing Edge Function starts a KHQR payment; our own `payments` row (RLS) tracks it. */
import { SUPABASE_URL, authFetch, authHeaders, getToken } from './auth';

const FN = `${SUPABASE_URL}/functions/v1/billing`;
const REST = `${SUPABASE_URL}/rest/v1`;
const PAYMENT_COLUMNS = 'id,plan_key,interval,price_cents,credit_cents,amount_cents,status,period_end,review_reason,created_at';

async function parse(res, fallback) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `${fallback} (${res.status})`);
    err.code = body?.error || body?.code;
    err.status = res.status;
    err.retryAfter = body?.retry_after ?? null;
    err.details = body;
    throw err;
  }
  return body;
}

/** Start (or reuse) a payment: `{ id, plan, interval, price_cents, credit_cents, amount_cents, status, qr_string, checkout_url, period_end }`. */
export async function startCheckout(plan, interval) {
  const res = await authFetch(`${FN}/checkout`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ plan, interval }),
  });
  return (await parse(res, 'Could not start the payment')).payment;
}

/** The current state of one of the user's payments (status, period_end, review_reason), or null (also when signed out). */
export async function getPayment(id) {
  const p = new URLSearchParams({ select: PAYMENT_COLUMNS, id: `eq.${id}`, limit: '1' });
  const res = await authFetch(`${REST}/payments?${p}`, { headers: authHeaders(getToken()) });
  const rows = await parse(res, 'Could not check the payment');
  return rows[0] || null;
}
