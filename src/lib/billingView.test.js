import { describe, expect, it } from 'vitest';
import {
  POLL_LIMIT_MS, canRetryCheckout, checkoutErrorMessage, checkoutPhase, creditLabel, formatDay, inRenewWindow, isFinalStatus,
  mergePolledPayment, paymentStatusText, phaseMessage, planAction, planCardState, pollDeadline, safeCheckoutUrl, usd,
} from './billingView';

const PLANS = [
  { key: 'basic', sortOrder: 1, cents: 0 },
  { key: 'pro', sortOrder: 2, cents: 1499 },
  { key: 'ultra', sortOrder: 3, cents: 19999 },
];
const plan = (key) => PLANS.find((p) => p.key === key);
const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

describe('usd and formatDay', () => {
  it('formats', () => {
    expect(usd(1499)).toBe('$14.99');
    expect(usd(199990)).toBe('$1,999.90');
    expect(usd(100)).toBe('$1.00');
    expect(formatDay('2027-01-20T03:00:00Z')).toBe('20 Jan 2027');
    expect(formatDay('2027-01-20T18:00:00Z')).toBe('21 Jan 2027');
    expect(formatDay(null)).toBe('');
    expect(formatDay('nope')).toBe('');
  });
});

describe('planAction', () => {
  it('signs up when signed out', () => {
    expect(planAction({ signedIn: false, plan: plan('pro'), currentKey: null, plans: PLANS })).toBe('signup');
  });
  it('upgrades, renews, or shows current / included', () => {
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'basic', plans: PLANS })).toBe('upgrade');
    expect(planAction({ signedIn: true, plan: plan('basic'), currentKey: 'basic', plans: PLANS })).toBe('current');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'pro', plans: PLANS, periodEnd: '2027-01-01T00:00:00Z' })).toBe('renew');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'pro', plans: PLANS, periodEnd: null })).toBe('current');
    expect(planAction({ signedIn: true, plan: plan('ultra'), currentKey: 'pro', plans: PLANS, periodEnd: '2027-01-01T00:00:00Z' })).toBe('upgrade');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'ultra', plans: PLANS })).toBe('included');
    expect(planAction({ signedIn: true, plan: plan('basic'), currentKey: 'pro', plans: PLANS })).toBe('included');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: null, plans: PLANS })).toBe('upgrade');
  });
  it('never offers to buy while the plan is loading or unknown', () => {
    for (const key of ['basic', 'pro', 'ultra']) {
      expect(planAction({ signedIn: true, plan: plan(key), currentKey: null, plans: PLANS, planState: 'loading' })).toBe('loading');
      expect(planAction({ signedIn: true, plan: plan(key), currentKey: null, plans: PLANS, planState: 'unknown' })).toBe('unknown');
    }
    expect(planAction({ signedIn: false, plan: plan('pro'), currentKey: null, plans: PLANS, planState: 'loading' })).toBe('signup');
  });
  it('sends a paid plan with no end date (set up by the team) to the team', () => {
    expect(planAction({ signedIn: true, plan: plan('ultra'), currentKey: 'pro', plans: PLANS, periodEnd: null })).toBe('team');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'pro', plans: PLANS, periodEnd: null })).toBe('current');
    expect(planAction({ signedIn: true, plan: plan('basic'), currentKey: 'pro', plans: PLANS, periodEnd: null })).toBe('included');
  });
});

describe('planCardState', () => {
  const now = new Date('2026-12-26T00:00:00Z');
  const ent = (planKey, periodEnd) => ({ planKey, periodEnd });
  it('says until, ended, or nothing, and when to renew', () => {
    expect(planCardState(ent('pro', '2027-03-01T00:00:00Z'), now)).toEqual({ dateText: 'until 1 Mar 2027', renew: false });
    expect(planCardState(ent('pro', '2026-12-30T00:00:00Z'), now)).toEqual({ dateText: 'until 30 Dec 2026', renew: true });
    expect(planCardState(ent('pro', '2026-12-20T00:00:00Z'), now)).toEqual({ dateText: 'ended 20 Dec 2026', renew: true });
    expect(planCardState(ent('pro', '2026-12-26T00:00:00Z'), now)).toEqual({ dateText: 'ended 26 Dec 2026', renew: true });
    expect(planCardState(ent('pro', null), now)).toEqual({ dateText: '', renew: false });
    expect(planCardState(ent('basic', '2026-12-20T00:00:00Z'), now)).toEqual({ dateText: '', renew: false });
  });
});

describe('inRenewWindow', () => {
  const now = new Date('2026-12-26T00:00:00Z');
  it('is true only within 7 days before the end', () => {
    expect(inRenewWindow('2027-01-01T00:00:00Z', now)).toBe(true);
    expect(inRenewWindow('2027-01-03T00:00:01Z', now)).toBe(false);
    expect(inRenewWindow('2026-12-25T00:00:00Z', now)).toBe(false);
    expect(inRenewWindow('2027-01-02T00:00:00Z', now)).toBe(true); // exactly 7 days
    expect(inRenewWindow('2026-12-26T00:00:00Z', now)).toBe(false); // ends now
    expect(inRenewWindow(null, now)).toBe(false);
  });
});

describe('paymentStatusText and isFinalStatus', () => {
  it('says what is happening', () => {
    expect(paymentStatusText('pending')).toBe('Scan with ABA or any KHQR bank app.');
    expect(paymentStatusText('scanned')).toBe('Opened in your bank app. Waiting for payment…');
    expect(paymentStatusText('paid', 'Pro', '2027-01-20T03:00:00Z')).toBe("You're on Pro until 20 Jan 2027.");
    expect(paymentStatusText('paid', 'Pro', null)).toBe("Payment received. We couldn't add it to your plan automatically, so we'll review it and contact you within one business day.");
    expect(paymentStatusText('expired')).toBe("This QR has expired. If you already paid, don't pay again — your plan updates within a few minutes.");
    expect(paymentStatusText('failed')).toBe('This payment did not go through.');
    expect(['paid', 'expired', 'failed'].every(isFinalStatus)).toBe(true);
    expect(isFinalStatus('scanned')).toBe(false);
  });
});

describe('checkoutErrorMessage', () => {
  it('explains each refusal', () => {
    expect(checkoutErrorMessage(err('billing_off'))).toBe('Payments open soon.');
    expect(checkoutErrorMessage(err('payments_paused'))).toBe('Payments are paused for a moment. Please try again later.');
    expect(checkoutErrorMessage(err('busy', { retryAfter: 12 }))).toBe('Busy right now. Try again in 12 seconds.');
    expect(checkoutErrorMessage(err('too_many'))).toBe('You started several payments in a few minutes. Wait a little, then try again.');
    expect(checkoutErrorMessage(err('downgrade', { details: { current_plan: 'ultra', current_period_end: '2027-01-20T03:00:00Z' } })))
      .toBe("You're on Ultra until 20 Jan 2027. You can move to a lower plan when it ends.");
    expect(checkoutErrorMessage(err('no_end_date'))).toBe('Your plan was set up by our team and has no end date. Contact us to change it.');
    expect(checkoutErrorMessage(err('provider_unreachable'))).toBe("Couldn't reach the payment service. Try again.");
    expect(checkoutErrorMessage(err('Unauthorized'))).toBe('Sign in again to continue.');
    expect(checkoutErrorMessage(new Error('x'))).toBe("Couldn't start the payment. Try again.");
    for (const code of ['bad_request', 'unknown_plan', 'free_plan']) {
      expect(checkoutErrorMessage(err(code))).toBe("This plan can't be bought here. Contact us if you think this is wrong.");
    }
  });
});

describe('canRetryCheckout', () => {
  it('offers a retry only when trying again can help', () => {
    expect(['busy', 'too_many', 'provider_unreachable', 'payments_paused', 'internal_error'].every((c) => canRetryCheckout(err(c)))).toBe(true);
    expect(canRetryCheckout(new Error('network'))).toBe(true);
    expect(['billing_off', 'downgrade', 'no_end_date', 'free_plan', 'unknown_plan', 'bad_request', 'Unauthorized']
      .some((c) => canRetryCheckout(err(c)))).toBe(false);
  });
});

describe('checkoutPhase', () => {
  const drawError = { text: "Couldn't draw the QR.", retry: true };
  it('lets a final payment status win over an error', () => {
    expect(checkoutPhase({ hasPayment: true, status: 'paid', periodEnd: '2027-01-20T03:00:00Z', error: drawError })).toBe('paid');
    expect(checkoutPhase({ hasPayment: true, status: 'paid', periodEnd: null, error: drawError })).toBe('review');
    expect(checkoutPhase({ hasPayment: true, status: 'expired', error: drawError })).toBe('expired');
    expect(checkoutPhase({ hasPayment: true, status: 'failed', error: drawError })).toBe('failed');
  });
  it('holds a paid payment with no period for review', () => {
    expect(checkoutPhase({ hasPayment: true, status: 'paid', periodEnd: null, error: null })).toBe('review');
    expect(checkoutPhase({ hasPayment: true, status: 'paid', error: null })).toBe('review');
    expect(checkoutPhase({ hasPayment: true, status: 'paid', periodEnd: '2027-01-20T03:00:00Z', error: null })).toBe('paid');
  });
  it('holds a payment the server flagged (review_reason) for review', () => {
    for (const reason of ['mismatch', 'gave_up']) {
      expect(checkoutPhase({ hasPayment: true, status: 'pending', reviewReason: reason, error: null })).toBe('review');
      expect(checkoutPhase({ hasPayment: true, status: 'scanned', reviewReason: reason, stopped: true, error: drawError })).toBe('review');
      expect(checkoutPhase({ hasPayment: true, status: 'expired', reviewReason: reason, error: null })).toBe('review');
    }
    expect(checkoutPhase({ hasPayment: true, status: 'paid', periodEnd: '2027-01-20T03:00:00Z', reviewReason: 'mismatch', error: null })).toBe('paid');
    expect(checkoutPhase({ hasPayment: true, status: 'pending', reviewReason: null, error: null })).toBe('open');
  });
  it('shows that it stopped checking, unless the payment is final', () => {
    expect(checkoutPhase({ hasPayment: true, status: 'pending', stopped: true, error: null })).toBe('stopped');
    expect(checkoutPhase({ hasPayment: true, status: 'scanned', stopped: true, error: drawError })).toBe('stopped');
    expect(checkoutPhase({ hasPayment: true, status: 'paid', periodEnd: '2027-01-20T03:00:00Z', stopped: true, error: null })).toBe('paid');
  });
  it('shows an error, the spinner, or the open QR otherwise', () => {
    expect(checkoutPhase({ hasPayment: true, status: 'scanned', error: drawError })).toBe('error');
    expect(checkoutPhase({ hasPayment: false, status: undefined, error: drawError })).toBe('error');
    expect(checkoutPhase({ hasPayment: false, status: undefined, error: null })).toBe('loading');
    expect(checkoutPhase({ hasPayment: true, status: 'pending', error: null })).toBe('open');
    expect(checkoutPhase({ hasPayment: true, status: 'scanned', error: null })).toBe('open');
  });
});

describe('creditLabel', () => {
  it('names the plan whose unused time comes off', () => {
    expect(creditLabel(920, 'Pro')).toBe('−$9.20 for unused Pro time');
    expect(creditLabel(920, '')).toBe('−$9.20 for unused time on your current plan');
  });
});

describe('mergePolledPayment', () => {
  const prev = (status, extra = {}) => ({ id: 'a', status, qr_string: 'QR', period_end: null, ...extra });
  it('takes the new status, period_end and created_at', () => {
    expect(mergePolledPayment(prev('pending'), { id: 'a', status: 'scanned', period_end: null, created_at: '2026-12-26T00:00:00Z' }))
      .toEqual({ ...prev('scanned'), review_reason: null, created_at: '2026-12-26T00:00:00Z' });
    expect(mergePolledPayment(prev('scanned'), { id: 'a', status: 'paid', period_end: '2027-01-20T03:00:00Z' }))
      .toMatchObject({ status: 'paid', period_end: '2027-01-20T03:00:00Z', qr_string: 'QR' });
  });
  it('carries review_reason', () => {
    expect(mergePolledPayment(prev('scanned'), { id: 'a', status: 'scanned', period_end: null, review_reason: 'mismatch' }))
      .toMatchObject({ status: 'scanned', review_reason: 'mismatch' });
    expect(mergePolledPayment(prev('scanned'), { id: 'a', status: 'scanned', period_end: null }).review_reason).toBe(null);
  });
  it('ignores another payment, a missing row and a missing previous payment', () => {
    const p = prev('pending');
    expect(mergePolledPayment(p, { id: 'b', status: 'paid' })).toBe(p);
    expect(mergePolledPayment(p, null)).toBe(p);
    expect(mergePolledPayment(null, { id: 'a', status: 'paid' })).toBe(null);
  });
  it('never moves away from paid, and leaves a final status only for expired to paid', () => {
    const paid = prev('paid', { period_end: '2027-01-20T03:00:00Z' });
    expect(mergePolledPayment(paid, { id: 'a', status: 'pending', period_end: null })).toBe(paid);
    expect(mergePolledPayment(paid, { id: 'a', status: 'expired', period_end: null })).toBe(paid);
    const failed = prev('failed');
    expect(mergePolledPayment(failed, { id: 'a', status: 'paid', period_end: 'x' })).toBe(failed);
    expect(mergePolledPayment(prev('expired'), { id: 'a', status: 'pending' })).toEqual(prev('expired'));
    expect(mergePolledPayment(prev('expired'), { id: 'a', status: 'paid', period_end: '2027-01-20T03:00:00Z' }))
      .toMatchObject({ status: 'paid', period_end: '2027-01-20T03:00:00Z' });
  });
});

describe('pollDeadline', () => {
  it('counts from when the payment was created, else from when the popup got it', () => {
    const created = '2026-12-26T00:00:00Z';
    expect(pollDeadline(created, 999)).toBe(Date.parse(created) + POLL_LIMIT_MS);
    expect(pollDeadline(undefined, 1000)).toBe(1000 + POLL_LIMIT_MS);
    expect(pollDeadline('nope', 1000)).toBe(1000 + POLL_LIMIT_MS);
  });
});

describe('phaseMessage', () => {
  it('has one line for each phase', () => {
    expect(phaseMessage('loading')).toBe('Preparing your QR…');
    expect(phaseMessage('open', { status: 'scanned' })).toBe('Opened in your bank app. Waiting for payment…');
    expect(phaseMessage('paid', { planName: 'Pro', periodEnd: '2027-01-20T03:00:00Z' })).toBe("You're on Pro until 20 Jan 2027.");
    expect(phaseMessage('review', { planName: 'Pro' })).toBe(paymentStatusText('paid', 'Pro', null));
    expect(phaseMessage('expired')).toBe(paymentStatusText('expired'));
    expect(phaseMessage('failed')).toBe('This payment did not go through.');
    expect(phaseMessage('stopped')).toBe("We stopped checking. If you already paid, don't pay again — your plan updates within a few minutes.");
    expect(phaseMessage('error', { errorText: 'Payments open soon.' })).toBe('Payments open soon.');
  });
});

describe('safeCheckoutUrl', () => {
  it('keeps only https links', () => {
    expect(safeCheckoutUrl('https://pay.example/x')).toBe('https://pay.example/x');
    expect(safeCheckoutUrl('http://pay.example/x')).toBe(null);
    expect(safeCheckoutUrl('javascript:alert(1)')).toBe(null);
    expect(safeCheckoutUrl(null)).toBe(null);
  });
});

describe('a billing function that is not deployed yet', () => {
  it('reads as "Payments open soon." and offers no retry', () => {
    const notFound = [err('NOT_FOUND', { status: 404 }), err(undefined, { status: 404 }), err('NOT_FOUND')];
    for (const e of notFound) {
      expect(checkoutErrorMessage(e)).toBe('Payments open soon.');
      expect(canRetryCheckout(e)).toBe(false);
    }
  });
  it('leaves a network failure (no CORS) retryable with the general message', () => {
    const e = new TypeError('Failed to fetch');
    expect(checkoutErrorMessage(e)).toBe("Couldn't start the payment. Try again.");
    expect(canRetryCheckout(e)).toBe(true);
  });
});
