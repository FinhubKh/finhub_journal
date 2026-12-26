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
      listUnsettled: vi.fn(async () => []),
      touchPayment: vi.fn(async () => {}),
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

  it.each([
    [{ status: 'paid', amount: '1.00', currency: 'USD', reference_id: 'order-1' }],
    [{ status: 'paid', amount: '14.99', currency: 'KHR', reference_id: 'order-1' }],
    [{ status: 'paid', amount: '14.99', currency: 'USD', reference_id: 'order-9' }],
  ])('refuses a mismatch and logs it: %j', async (remote) => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue(remote);
    expect(await processEvent(completed, deps)).toEqual({ done: true, error: 'mismatch' });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
    expect(deps.log.error).toHaveBeenCalled();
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
    expect(deps.db.listUnsettled).not.toHaveBeenCalled();
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(1);
    expect(deps.db.finishEvent.mock.calls.map(([id]) => id)).toEqual([6, 7]);
  });

  it('runs every claimed event', async () => {
    const deps = makeDeps();
    deps.db.claimDueEvents.mockResolvedValue([completed, { ...completed, id: 8, event: 'payment.scanned' }]);
    expect(await sweep(deps)).toEqual({ claimed: 2, done: 2, reconciled: 0 });
    expect(deps.db.claimDueEvents).toHaveBeenCalledWith(20, 120);
  });
});

describe('sweep: reconciling payments with no webhook', () => {
  const unsettled = (...ids) => ids.map((id) => ({ id: `order-${id}`, cutluy_id: id }));
  const withRemote = (statuses) => {
    const deps = makeDeps();
    deps.db.listUnsettled.mockResolvedValue(unsettled(...Object.keys(statuses)));
    deps.cutluy.getPayment.mockImplementation(async (id) => {
      if (statuses[id] instanceof Error) throw statuses[id];
      return { status: statuses[id] };
    });
    return deps;
  };

  it('looks at payments between 24 hours and 2 minutes old, ten at most', async () => {
    const deps = makeDeps();
    await sweep(deps);
    expect(deps.db.listUnsettled).toHaveBeenCalledWith('2026-12-25T10:00:00.000Z', '2026-12-26T09:58:00.000Z', 10);
  });

  it('queues a completed event for a paid one, without applying it in this sweep', async () => {
    const deps = withRemote({ PU1: 'paid' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.db.queueEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: 'payment.completed', body: { source: 'reconcile' } });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it('does not count an event that is already stored', async () => {
    const deps = withRemote({ PU1: 'paid' });
    deps.db.queueEvent.mockResolvedValue(null);
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 0 });
  });

  it('closes expired and failed ones, and leaves open ones alone', async () => {
    const deps = withRemote({ PU1: 'expired', PU2: 'failed', PU3: 'pending', PU4: 'scanned' });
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

  it('marks every still-open payment it checked, so the next run takes others first', async () => {
    const deps = withRemote({ PU1: 'pending', PU2: 'scanned', PU3: 'paid', PU4: new CutluyError(404, 'not_found'), PU5: 'expired' });
    await sweep(deps);
    expect(deps.db.touchPayment.mock.calls).toEqual([['PU1'], ['PU2'], ['PU3'], ['PU4']]);
  });

  it('carries on when marking a payment fails', async () => {
    const deps = withRemote({ PU1: 'pending', PU2: 'paid' });
    deps.db.touchPayment.mockRejectedValueOnce(new Error('db down'));
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 1 });
    expect(deps.log.warn).toHaveBeenCalledWith('billing: could not mark a payment as checked', { payment: 'order-PU1', code: 'db down' });
  });

  it('stops on a 429', async () => {
    const deps = withRemote({ PU1: new CutluyError(429, 'rate_limited', '', 20), PU2: 'paid' });
    expect(await sweep(deps)).toEqual({ claimed: 0, done: 0, reconciled: 0, stopped: true });
    expect(deps.cutluy.getPayment).toHaveBeenCalledTimes(1);
    expect(deps.db.touchPayment).not.toHaveBeenCalled();
  });
});
