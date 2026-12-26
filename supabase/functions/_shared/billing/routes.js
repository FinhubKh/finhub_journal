/**
 * Billing Edge Function routes:
 * - POST /billing/checkout  user JWT: start (or reuse) a KHQR payment for a plan
 * - POST /billing/webhook   CutLuy, signed: store the event, answer, process in the background
 * - POST /billing/sweep     pg_cron, x-sync-secret = BILLING_SYNC_SECRET: retry unprocessed events, reconcile open payments
 */
import { secretMatches } from '../markets/secret.js';
import { handleCheckout } from './checkout.js';
import { sweep } from './events.js';
import { handleWebhook } from './webhook.js';

export async function handleBillingRequest(req, deps) {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const route = path.slice(path.lastIndexOf('/') + 1);
  if (req.method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } };
  if (route === 'checkout') return handleCheckout(req, deps);
  if (route === 'webhook') return handleWebhook(req, deps);
  if (route === 'sweep') {
    if (!secretMatches(req.headers.get('x-sync-secret'), deps.syncSecret)) return { status: 401, body: { error: 'Unauthorized' } };
    return { status: 200, body: await sweep(deps) };
  }
  return { status: 404, body: { error: 'not_found' } };
}
