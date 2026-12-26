/** Words and choices for paying for a plan (CutLuy KHQR). The server decides prices and periods; this only shows them. */

export const POLL_MS = 3000;
export const POLL_LIMIT_MS = 15 * 60 * 1000;
export const RENEW_WINDOW_DAYS = 7;

const FINAL = new Set(['paid', 'expired', 'failed']);
const PLAN_NAMES = { basic: 'Basic', pro: 'Pro', ultra: 'Ultra' };
// Paid but not applied (lower plan, stale credit, no end date): the database holds it for the team to review.
const REVIEW_TEXT =
  "Payment received. We couldn't add it to your plan automatically, so we'll review it and contact you within one business day.";

export const isFinalStatus = (status) => FINAL.has(status);

export const usd = (cents) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "20 Jan 2027", in Phnom Penh time. Empty for a missing or unreadable date. */
export function formatDay(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Phnom_Penh' });
}

/** True from 7 days before a plan ends until it ends. */
export function inRenewWindow(periodEnd, now = new Date(), days = RENEW_WINDOW_DAYS) {
  if (!periodEnd) return false;
  const end = Date.parse(periodEnd);
  if (Number.isNaN(end)) return false;
  const left = end - now.getTime();
  return left > 0 && left <= days * 86_400_000;
}

/**
 * Which button a plan card shows: 'signup' | 'current' | 'renew' | 'upgrade' | 'included'.
 * Your own paid plan with an end date can be renewed any time (the time adds on top).
 */
export function planAction({ signedIn, plan, currentKey, plans, periodEnd = null }) {
  if (!signedIn) return 'signup';
  const current = currentKey || 'basic';
  if (plan.key === current) return plan.cents > 0 && periodEnd ? 'renew' : 'current';
  if (plan.cents === 0) return 'included';
  const rank = (key) => plans.find((p) => p.key === key)?.sortOrder ?? 0;
  return rank(plan.key) > rank(current) ? 'upgrade' : 'included';
}

export function paymentStatusText(status, planName = '', periodEnd = null) {
  switch (status) {
    case 'scanned':
      return 'Opened in your bank app. Waiting for payment…';
    case 'paid':
      return periodEnd ? `You're on ${planName} until ${formatDay(periodEnd)}.` : REVIEW_TEXT;
    case 'expired':
      return 'This QR has expired.';
    case 'failed':
      return 'This payment did not go through.';
    default:
      return 'Scan with ABA or any KHQR bank app.';
  }
}

export function checkoutErrorMessage(err) {
  switch (err?.code) {
    case 'billing_off':
      return 'Payments open soon.';
    case 'payments_paused':
      return 'Payments are paused for a moment. Please try again later.';
    case 'busy':
      return `Busy right now. Try again in ${err.retryAfter ?? 30} seconds.`;
    case 'too_many':
      return 'You started several payments in a few minutes. Wait a little, then try again.';
    case 'downgrade': {
      const name = PLAN_NAMES[err.details?.current_plan] || 'a higher plan';
      const until = formatDay(err.details?.current_period_end);
      return `You're on ${name}${until ? ` until ${until}` : ''}. You can move to a lower plan when it ends.`;
    }
    case 'no_end_date':
      return 'Your plan has no end date, so there is nothing to renew.';
    case 'provider_unreachable':
      return "Couldn't reach the payment service. Try again.";
    case 'Unauthorized':
      return 'Sign in again to continue.';
    case 'bad_request':
    case 'unknown_plan':
    case 'free_plan':
      return "This plan can't be bought here. Contact us if you think this is wrong.";
    default:
      return "Couldn't start the payment. Try again.";
  }
}

// Refusals that the same request will get again: the popup offers Close, not "Try again".
const FINAL_REFUSALS = new Set(['billing_off', 'downgrade', 'no_end_date', 'free_plan', 'unknown_plan', 'bad_request', 'Unauthorized']);

export const canRetryCheckout = (err) => !FINAL_REFUSALS.has(err?.code);

/** The credit line in the popup: "−$9.20 for unused Pro time". */
export const creditLabel = (cents, planName) =>
  `−${usd(cents)} for unused ${planName ? `${planName} time` : 'time on your current plan'}`;

/**
 * What the popup shows: 'paid' | 'review' | 'expired' | 'failed' | 'error' | 'loading' | 'open'.
 * A final payment status wins over an error, so paying through the payment page after the QR could not be drawn
 * still ends on "You're on Pro until …". Paid with no period_end means the payment is held for review.
 */
export function checkoutPhase({ hasPayment, status, periodEnd = null, error }) {
  if (hasPayment && status === 'paid') return periodEnd ? 'paid' : 'review';
  if (hasPayment && isFinalStatus(status)) return status;
  if (error) return 'error';
  return hasPayment ? 'open' : 'loading';
}
