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
 * Which button a plan card shows: 'signup' | 'loading' | 'unknown' | 'current' | 'renew' | 'upgrade' | 'included' | 'team'.
 * planState: 'loading' | 'unknown' | 'known'. Nothing is offered for sale until the user's plan is known.
 * Your own paid plan with an end date can be renewed any time (the time adds on top). A paid plan with no end
 * date was set up by the team: the server refuses to sell on top of it ('team').
 */
export function planAction({ signedIn, plan, currentKey, plans, periodEnd = null, planState = 'known' }) {
  if (!signedIn) return 'signup';
  if (planState === 'loading' || planState === 'unknown') return planState;
  const current = currentKey || 'basic';
  if (plan.key === current) return plan.cents > 0 && periodEnd ? 'renew' : 'current';
  if (plan.cents === 0) return 'included';
  const rank = (key) => plans.find((p) => p.key === key)?.sortOrder ?? 0;
  if (rank(plan.key) <= rank(current)) return 'included';
  return current !== 'basic' && !periodEnd ? 'team' : 'upgrade';
}

/** Settings plan card: "until 20 Jan 2027" / "ended 20 Dec 2026", and whether to push Renew. */
export function planCardState(ent, now = new Date()) {
  const end = ent.periodEnd ? Date.parse(ent.periodEnd) : Number.NaN;
  if (ent.planKey === 'basic' || Number.isNaN(end)) return { dateText: '', renew: false };
  if (end <= now.getTime()) return { dateText: `ended ${formatDay(ent.periodEnd)}`, renew: true };
  return { dateText: `until ${formatDay(ent.periodEnd)}`, renew: inRenewWindow(ent.periodEnd, now) };
}

export function paymentStatusText(status, planName = '', periodEnd = null) {
  switch (status) {
    case 'scanned':
      return 'Opened in your bank app. Waiting for payment…';
    case 'paid':
      return periodEnd ? `You're on ${planName} until ${formatDay(periodEnd)}.` : REVIEW_TEXT;
    case 'expired':
      return "This QR has expired. If you already paid, don't pay again — your plan updates within a few minutes.";
    case 'failed':
      return 'This payment did not go through.';
    default:
      return 'Scan with ABA or any KHQR bank app.';
  }
}

// A billing function that is not deployed yet: the gateway answers 404 (code NOT_FOUND, or no body).
const notDeployed = (err) => err?.status === 404 || err?.code === 'NOT_FOUND';

export function checkoutErrorMessage(err) {
  if (notDeployed(err)) return 'Payments open soon.';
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
      return 'Your plan was set up by our team and has no end date. Contact us to change it.';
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

export const canRetryCheckout = (err) => !notDeployed(err) && !FINAL_REFUSALS.has(err?.code);

/** The credit line in the popup: "−$9.20 for unused Pro time". */
export const creditLabel = (cents, planName) =>
  `−${usd(cents)} for unused ${planName ? `${planName} time` : 'time on your current plan'}`;

/**
 * What the popup shows: 'paid' | 'review' | 'expired' | 'failed' | 'stopped' | 'error' | 'loading' | 'open'.
 * 'stopped': the popup gave up checking (time limit) without a final status from the server.
 * A final payment status wins over an error, so paying through the payment page after the QR could not be drawn
 * still ends on "You're on Pro until …". Paid with no period_end means the payment is held for review; so does a
 * review_reason set by the server ('mismatch' | 'gave_up') while the status is still open.
 */
export function checkoutPhase({ hasPayment, status, periodEnd = null, reviewReason = null, stopped = false, error }) {
  if (hasPayment && status === 'paid') return periodEnd ? 'paid' : 'review';
  if (hasPayment && reviewReason) return 'review';
  if (hasPayment && isFinalStatus(status)) return status;
  if (hasPayment && stopped) return 'stopped';
  if (error) return 'error';
  return hasPayment ? 'open' : 'loading';
}

const STOPPED_TEXT = "We stopped checking. If you already paid, don't pay again — your plan updates within a few minutes.";

/** The popup's one status line for a phase (see checkoutPhase). */
export function phaseMessage(phase, { status, planName = '', periodEnd = null, errorText = '' } = {}) {
  switch (phase) {
    case 'loading':
      return 'Preparing your QR…';
    case 'paid':
    case 'review':
      return paymentStatusText('paid', planName, phase === 'paid' ? periodEnd : null);
    case 'stopped':
      return STOPPED_TEXT;
    case 'error':
      return errorText;
    case 'open':
      return paymentStatusText(status);
    default:
      return paymentStatusText(phase);
  }
}

/**
 * Fold a polled payments row into the popup's payment. Rows for another payment are ignored, and a final status
 * stays put (polls can answer out of order), except expired -> paid: money that arrives late still counts.
 */
export function mergePolledPayment(prev, row) {
  if (!prev || !row || row.id !== prev.id) return prev;
  if (isFinalStatus(prev.status) && !(prev.status === 'expired' && row.status === 'paid')) return prev;
  const next = { ...prev, status: row.status, period_end: row.period_end ?? null, review_reason: row.review_reason ?? null };
  if (row.created_at) next.created_at = row.created_at;
  return next;
}

/** When the popup stops checking: POLL_LIMIT_MS after the payment was created, else after the popup received it. */
export function pollDeadline(createdAt, receivedAtMs, limitMs = POLL_LIMIT_MS) {
  const created = createdAt ? Date.parse(createdAt) : Number.NaN;
  return (Number.isNaN(created) ? receivedAtMs : created) + limitMs;
}

/** Only an https link is shown as "Open payment page". */
export const safeCheckoutUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);
