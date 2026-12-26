import { describe, expect, it } from 'vitest';
import {
  canRetryCheckout, checkoutErrorMessage, checkoutPhase, creditLabel, formatDay, inRenewWindow, isFinalStatus, paymentStatusText, planAction, usd,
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
    expect(planAction({ signedIn: true, plan: plan('ultra'), currentKey: 'pro', plans: PLANS })).toBe('upgrade');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'ultra', plans: PLANS })).toBe('included');
    expect(planAction({ signedIn: true, plan: plan('basic'), currentKey: 'pro', plans: PLANS })).toBe('included');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: null, plans: PLANS })).toBe('upgrade');
  });
});

describe('inRenewWindow', () => {
  const now = new Date('2026-12-26T00:00:00Z');
  it('is true only within 7 days before the end', () => {
    expect(inRenewWindow('2027-01-01T00:00:00Z', now)).toBe(true);
    expect(inRenewWindow('2027-01-03T00:00:01Z', now)).toBe(false);
    expect(inRenewWindow('2026-12-25T00:00:00Z', now)).toBe(false);
    expect(inRenewWindow(null, now)).toBe(false);
  });
});

describe('paymentStatusText and isFinalStatus', () => {
  it('says what is happening', () => {
    expect(paymentStatusText('pending')).toBe('Scan with ABA or any KHQR bank app.');
    expect(paymentStatusText('scanned')).toBe('Opened in your bank app. Waiting for payment…');
    expect(paymentStatusText('paid', 'Pro', '2027-01-20T03:00:00Z')).toBe("You're on Pro until 20 Jan 2027.");
    expect(paymentStatusText('paid', 'Pro', null)).toBe("Payment received. We couldn't add it to your plan automatically, so we'll review it and contact you within one business day.");
    expect(paymentStatusText('expired')).toBe('This QR has expired.');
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
    expect(checkoutErrorMessage(err('no_end_date'))).toBe('Your plan has no end date, so there is nothing to renew.');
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
