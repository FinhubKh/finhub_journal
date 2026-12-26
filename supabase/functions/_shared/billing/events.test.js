import { describe, expect, it, vi } from 'vitest';
import { CutluyError } from './cutluy.js';
import { MAX_ATTEMPTS, backoffSeconds, eventPaymentId, processEvent, runEvent, sweep } from './events.js';

const NOW = new Date('2026-12-26T10:00:00Z');
const PAYMENT = { id: 'order-1', user_id: 'user-1', plan_key: 'pro', amount_cents: 1499, applied_at: null };

function makeDeps(over = {}) {
  return {
    now: () => NOW,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    cutluy: { getPayment: vi.fn(async () => ({ id: 'PU1', status: 'paid', amount: '14.99', currency: 'USD', reference_id: 'order-1' })) },
    db: {
      findPaymentByCutluyId: vi.fn(async () => ({ ...PAYMENT })),
      applyPayment: vi.fn(async () => '2027-01-26T10:00:00Z'),
      setStatus: vi.fn(async () => {}),
      finishEvent: vi.fn(async () => {}),
      claimDueEvents: vi.fn(async () => []),
      claimOpenPayments: vi.fn(async () => []),
      markForReview: vi.fn(async () => {}),
      reopenEvent: vi.fn(async () => null),
      queueEvent: vi.fn(async (evt) => ({ id: 99, attempts: 0, ...evt })),
    },
    ...over,
  };
}
const completed = { id: 7, cutluy_id: 'PU1', event: 'payment.completed', attempts: 0 };

describe('eventPaymentId', () => {
  it('finds the payment id in the usual shapes', () => {
    expect(eventPaymentId({ data: { id: 'PU1' } })).toBe('PU1');
    expect(eventPaymentId({ data: { payment: { id: 'PU2' } } })).toBe('PU2');
    expect(eventPaymentId({ payment: { id: 'PU3' } })).toBe('PU3');
    expect(eventPaymentId({ id: 'PU4', status: 'paid' })).toBe('PU4');
    expect(eventPaymentId({ data: { id: '  ' } })).toBeNull();
    expect(eventPaymentId(null)).toBeNull();
  });
});

describe('backoffSeconds', () => {
  it('doubles from a minute up to an hour, or follows Retry-After', () => {
    expect([1, 2, 3, 4].map((n) => backoffSeconds(n))).toEqual([60, 120, 240, 480]);
    expect(backoffSeconds(20)).toBe(3600);
    expect(backoffSeconds(1, 15)).toBe(15);
  });
});

describe('processEvent: payment.completed', () => {
  it('applies the plan only after CutLuy confirms paid with the same amount', async () => {
    const deps = makeDeps();
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.cutluy.getPayment).toHaveBeenCalledWith('PU1');
    expect(deps.db.applyPayment).toHaveBeenCalledWith('order-1');
  });

  it('does nothing for a payment already applied', async () => {
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue({ ...PAYMENT, applied_at: '2026-12-26T09:00:00Z' });
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.cutluy.getPayment).not.toHaveBeenCalled();
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it('waits when CutLuy does not say paid yet', async () => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue({ status: 'scanned', amount: '14.99', currency: 'USD' });
    expect(await processEvent(completed, deps)).toEqual({ done: false, error: 'not_paid_yet:scanned' });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it.each([['expired'], ['failed']])('closes the event when CutLuy says %s', async (status) => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue({ status, amount: '14.99', currency: 'USD' });
    expect(await processEvent(completed, deps)).toEqual({ done: true, error: `remote_${status}` });
    expect(deps.db.setStatus).toHaveBeenCalledWith('PU1', status, ['pending', 'scanned']);
    expect(deps.log.error).toHaveBeenCalledWith(
      `billing: completed event but CutLuy says ${status}`, { payment: 'order-1', cutluy: 'PU1' },
    );
    // No review_reason: it would hide the payment from reconcile, which must be able to reopen this event.
    expect(deps.db.markForReview).not.toHaveBeenCalled();
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 'paid', amount: '1.00', currency: 'USD', reference_id: 'order-1' }],
    [{ status: 'paid', amount: '14.99', currency: 'KHR', reference_id: 'order-1' }],
    [{ status: 'paid', amount: '14.99', currency: 'USD', reference_id: 'order-9' }],
  ])('refuses a mismatch and logs it: %j', async (remote) => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue(remote);
    expect(await processEvent(completed, deps)).toEqual({ done: true, error: 'mismatch' });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
    expect(deps.db.markForReview).toHaveBeenCalledWith('order-1', 'mismatch');
    expect(deps.log.error).toHaveBeenCalledWith(
      'billing: paid at CutLuy but not applied; review and refund by hand',
      expect.objectContaining({ payment: 'order-1', reason: 'mismatch' }),
    );
  });

  const paid = { status: 'paid', amount: '14.99', currency: 'USD' };

  it.each([
    ['no metadata', {}],
    ['the same user in metadata', { metadata: { user_id: 'user-1' } }],
  ])('applies a reply without reference_id and %s', async (_name, extra) => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue({ ...paid, ...extra });
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.db.applyPayment).toHaveBeenCalledWith('order-1');
    expect(deps.log.info).toHaveBeenCalledWith('billing: CutLuy reply had no reference_id; matched by payment id', { payment: 'order-1' });
  });

  it.each([
    ['no reference_id and another user in metadata', { metadata: { user_id: 'user-2' } }],
    ['a wrong reference_id', { reference_id: 'order-9', metadata: { user_id: 'user-1' } }],
    ['an empty reference_id', { reference_id: '' }],
  ])('refuses %s', async (_name, extra) => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue({ ...paid, ...extra });
    expect(await processEvent(completed, deps)).toEqual({ done: true, error: 'mismatch' });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
    expect(deps.log.error).toHaveBeenCalled();
    expect(deps.log.info).not.toHaveBeenCalled();
  });

  it('retries when the payment row is not stored yet', async () => {
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue(null);
    expect(await processEvent(completed, deps)).toEqual({ done: false, error: 'unknown_payment' });
  });

  it('logs a payment the database recorded but did not apply', async () => {
    const deps = makeDeps();
    deps.db.applyPayment.mockResolvedValue(null);
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.log.error).toHaveBeenCalledWith(expect.stringContaining('refund'), expect.any(Object));
  });
});

describe('processEvent: other events', () => {
  it('moves only pending or scanned payments, never a paid one', async () => {
    const deps = makeDeps();
    await processEvent({ ...completed, event: 'payment.scanned' }, deps);
    await processEvent({ ...completed, event: 'payment.expired' }, deps);
    await processEvent({ ...completed, event: 'payment.failed' }, deps);
    expect(deps.db.setStatus.mock.calls).toEqual([
      ['PU1', 'scanned', ['pending']],
      ['PU1', 'expired', ['pending', 'scanned']],
      ['PU1', 'failed', ['pending', 'scanned']],
    ]);
  });
});

describe('runEvent', () => {
  it('marks a done event processed', async () => {
    const deps = makeDeps();
    await runEvent(completed, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, { processed_at: NOW.toISOString(), attempts: 1, last_error: null });
  });

  it('schedules a retry with backoff, or after Retry-After on a 429', async () => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockRejectedValue(new CutluyError(429, 'rate_limited', '', 20));
    await runEvent({ ...completed, attempts: 2 }, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, {
      attempts: 3, last_error: 'rate_limited', next_attempt_at: new Date(NOW.getTime() + 20_000).toISOString(),
    });
  });

  it('gives up loudly after the last attempt', async () => {
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue(null);
    await runEvent({ ...completed, attempts: MAX_ATTEMPTS - 1 }, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, {
      processed_at: NOW.toISOString(), attempts: MAX_ATTEMPTS, last_error: 'gave_up: unknown_payment',
    });
    expect(deps.log.error).toHaveBeenCalled();
  });
});

describe('runEvent: failures', () => {
  const lastAttempt = { ...completed, attempts: MAX_ATTEMPTS - 1 };

  it('marks the order for review when a completed event gives up', async () => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue({ status: 'pending' });
    await runEvent(lastAttempt, deps);
    expect(deps.db.markForReview).toHaveBeenCalledWith('order-1', 'gave_up');
    expect(deps.log.error).toHaveBeenCalledWith(
      'billing: completed event not applied after 30 attempts; check the payment at CutLuy',
      { payment: 'order-1', cutluy: 'PU1', reason: 'gave_up', error: 'not_paid_yet:pending' },
    );
    expect(deps.log.error).not.toHaveBeenCalledWith('billing: paid at CutLuy but not applied; review and refund by hand', expect.anything());
  });

  it('says the money arrived when CutLuy confirmed it and applying keeps failing', async () => {
    const deps = makeDeps();
    deps.db.applyPayment.mockRejectedValue(new Error('db down'));
    await runEvent(lastAttempt, deps);
    expect(deps.db.markForReview).toHaveBeenCalledWith('order-1', 'gave_up');
    expect(deps.log.error).toHaveBeenCalledWith(
      'billing: paid at CutLuy but not applied; review and refund by hand',
      { payment: 'order-1', cutluy: 'PU1', reason: 'gave_up', error: 'db down' },
    );
  });

  it('marks nothing when another kind of event gives up', async () => {
    const deps = makeDeps();
    deps.db.setStatus.mockRejectedValue(new Error('db down'));
    await runEvent({ ...lastAttempt, event: 'payment.scanned' }, deps);
    expect(deps.db.markForReview).not.toHaveBeenCalled();
  });

  it('leaves the event unprocessed, with backoff, when applying the plan fails', async () => {
    const deps = makeDeps();
    deps.db.applyPayment.mockRejectedValue(new Error('db down'));
    expect((await runEvent(completed, deps)).done).toBe(false);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, {
      attempts: 1, last_error: 'db down', next_attempt_at: new Date(NOW.getTime() + 60_000).toISOString(),
    });
  });

  it('lets a failure to record the outcome reach the caller', async () => {
    const deps = makeDeps();
    deps.db.finishEvent.mockRejectedValue(new Error('db down'));
    await expect(runEvent(completed, deps)).rejects.toThrow('db down');
  });
});

describe('retry budget', () => {
  it('keeps retrying for about a day before giving up', async () => {
    expect(MAX_ATTEMPTS).toBe(30);
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue(null);
    await runEvent({ ...completed, attempts: 9 }, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, {
      attempts: 10, last_error: 'unknown_payment', next_attempt_at: new Date(NOW.getTime() + 3600_000).toISOString(),
    });
  });
});

describe('sweep', () => {
  it('stops at a CutLuy 429 and leaves the rest to their lease', async () => {
    const deps = makeDeps();
    deps.db.claimDueEvents.mockResolvedValue([
      { ...completed, id: 6, event: 'payment.scanned' }, completed, { ...completed, id: 8 },
    ]);
    deps.cutluy.getPayment.mockRejectedValue(new CutluyError(429, 'rate_limited', '', 20));
    expect(await sweep(deps)).toEqual({ claimed: 3, done: 1, reconciled: 0, stopped: true });
    expect(deps.db.claimOpenPayments).not.toHaveBeenCalled();
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(1);
    expect(deps.db.finishEvent.mock.calls.map(([id]) => id)).toEqual([6, 7]);
  });

  it.each([
    ['recording the outcome', (deps) => deps.db.finishEvent.mockRejectedValueOnce(new Error('db down'))],
    ['the gave-up lookup', (deps) => deps.db.findPaymentByCutluyId.mockRejectedValue(new Error('db down'))],
  ])('carries on with the next event when %s fails', async (_name, arrange) => {
    const deps = makeDeps();
    arrange(deps);
    deps.db.claimDueEvents.mockResolvedValue([
      { ...completed, attempts: MAX_ATTEMPTS - 1 }, { ...completed, id: 8, event: 'payment.scanned' },
    ]);
    expect(await sweep(deps)).toEqual({ claimed: 2, done: 1, reconciled: 0 });
    expect(deps.log.warn).toHaveBeenCalledWith('billing: could not run a webhook event', { event: 7, error: 'db down' });
    expect(deps.db.finishEvent).toHaveBeenCalledWith(8, expect.objectContaining({ processed_at: NOW.toISOString() }));
  });

  it('runs every claimed event', async () => {
    const deps = makeDeps();
    deps.db.claimDueEvents.mockResolvedValue([completed, { ...completed, id: 8, event: 'payment.scanned' }]);
    expect(await sweep(deps)).toEqual({ claimed: 2, done: 2, reconciled: 0 });
    expect(deps.db.claimDueEvents).toHaveBeenCalledWith(20, 120);
  });
});

describe('sweep: reconciling payments with no webhook', () => {
  const withRemote = (statuses, local = {}) => {
    const deps = makeDeps();
    deps.db.claimOpenPayments.mockResolvedValue(
      Object.keys(statuses).map((id) => ({ id: `order-${id}`, cutluy_id: id, status: local[id] ?? 'pending' })),
    );
    deps.cutluy.getPayment.mockImplementation(async (id) => {
      if (statuses[id] instanceof Error) throw statuses[id];
      return { status: statuses[id] };
    });
    return deps;
  };

  it('claims ten open payments not checked in the last minute', async () => {
    const deps = makeDeps();
    await sweep(deps);
    expect(deps.db.claimOpenPayments).toHaveBeenCalledWith(10, 60);
  });

  it('queues a completed event for a paid one, without applying it in this sweep', async () => {
    const deps = withRemote({ PU1: 'paid' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.db.queueEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: 'payment.completed', body: { source: 'reconcile' } });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it.each([['expired'], ['failed']])('queues a paid one even when our row says %s', async (status) => {
    const deps = withRemote({ PU1: 'paid' }, { PU1: status });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.db.queueEvent).toHaveBeenCalled();
  });

  it('writes nothing for a closed row that CutLuy also calls closed', async () => {
    const deps = withRemote({ PU1: 'expired', PU2: 'failed' }, { PU1: 'expired', PU2: 'expired' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 0 });
    expect(deps.db.setStatus).not.toHaveBeenCalled();
  });

  it('does not count an event that is already stored', async () => {
    const deps = withRemote({ PU1: 'paid' });
    deps.db.queueEvent.mockResolvedValue(null);
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 0 });
  });

  it('reopens a completed event that had been closed as expired or failed', async () => {
    const deps = withRemote({ PU1: 'paid' }, { PU1: 'expired' });
    deps.db.queueEvent.mockResolvedValue(null);
    deps.db.reopenEvent.mockResolvedValue({ id: 7 });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.db.reopenEvent).toHaveBeenCalledWith('PU1');
  });

  it('reopens a denied completed event once CutLuy says paid', async () => {
    // The two database rules this relies on: claiming skips payments under review, reopening needs remote_*.
    const payment = { ...PAYMENT, cutluy_id: 'PU1', status: 'pending', review_reason: null };
    const event = { ...completed, last_error: null };
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockImplementation(async () => ({ ...payment }));
    deps.db.setStatus.mockImplementation(async (_id, status) => { payment.status = status; });
    deps.db.markForReview.mockImplementation(async (_id, reason) => { payment.review_reason = reason; });
    deps.db.finishEvent.mockImplementation(async (_id, patch) => { Object.assign(event, patch); });
    deps.db.claimOpenPayments.mockImplementation(async () => (payment.review_reason ? [] : [{ ...payment }]));
    deps.db.queueEvent.mockResolvedValue(null);
    deps.db.reopenEvent.mockImplementation(async () => (event.last_error?.startsWith('remote_') ? event : null));

    deps.cutluy.getPayment.mockResolvedValue({ status: 'expired' });
    await runEvent(event, deps);
    expect(payment).toMatchObject({ status: 'expired', review_reason: null });

    deps.cutluy.getPayment.mockResolvedValue({ status: 'paid' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.db.reopenEvent).toHaveBeenCalledWith('PU1');
  });

  it('closes expired and failed ones, and leaves open ones alone', async () => {
    const deps = withRemote({ PU1: 'expired', PU2: 'failed', PU3: 'pending', PU4: 'scanned' }, { PU2: 'scanned' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 2 });
    expect(deps.db.setStatus.mock.calls).toEqual([
      ['PU1', 'expired', ['pending', 'scanned']],
      ['PU2', 'failed', ['pending', 'scanned']],
    ]);
    expect(deps.db.queueEvent).not.toHaveBeenCalled();
  });

  it('logs a network error and carries on', async () => {
    const deps = withRemote({ PU1: new CutluyError(0, 'network'), PU2: 'paid' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.log.warn).toHaveBeenCalledWith('billing: could not reconcile a payment', { payment: 'order-PU1', code: 'network' });
  });

  it('warns and carries on when queueing fails', async () => {
    const deps = withRemote({ PU1: 'paid', PU2: 'paid' });
    deps.db.queueEvent.mockRejectedValueOnce(new Error('db down'));
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.log.warn).toHaveBeenCalledWith('billing: could not reconcile a payment', { payment: 'order-PU1', code: 'db down' });
  });

  it('stops on a 429', async () => {
    const deps = withRemote({ PU1: new CutluyError(429, 'rate_limited', '', 20), PU2: 'paid' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 0, stopped: true });
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(1);
  });
});

describe('sweep: time budget', () => {
  // Every CutLuy call takes `seconds` on the injected clock.
  const slow = (seconds) => {
    let ms = NOW.getTime();
    const deps = makeDeps({ now: () => new Date(ms) });
    deps.cutluy.getPayment.mockImplementation(async () => {
      ms += seconds * 1000;
      return { status: 'pending' };
    });
    return deps;
  };

  const events = (n) => Array.from({ length: n }, (_, i) => ({ ...completed, id: i + 1 }));
  const open = (n) => Array.from({ length: n }, (_, i) => ({ id: `order-${i}`, cutluy_id: `PU${i}`, status: 'pending' }));

  it('starts no more events after 15 seconds', async () => {
    const deps = slow(8);
    deps.db.claimDueEvents.mockResolvedValue(events(3));
    expect(await sweep(deps)).toEqual({ claimed: 3, done: 0, reconciled: 0, budget_hit: true });
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(2);
    expect(deps.db.claimOpenPayments).toHaveBeenCalled();
  });

  it('still gives reconcile 5 seconds after slow events overran', async () => {
    const deps = slow(11);
    deps.db.claimDueEvents.mockResolvedValue(events(3));
    deps.db.claimOpenPayments.mockResolvedValue(open(3));
    expect(await sweep(deps)).toEqual({ claimed: 3, done: 0, reconciled: 0, budget_hit: true });
    // Two events (22 s), then one reconcile before its 5 seconds are used up.
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(3);
  });

  it('gives reconcile the rest of the 20 seconds when events are quick', async () => {
    const deps = slow(6);
    deps.db.claimOpenPayments.mockResolvedValue(open(6));
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 0, budget_hit: true });
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(4);
  });
});
