import { describe, expect, it, vi } from 'vitest';
import { CHECKOUT_LIMIT, handleCheckout, publicPayment } from './checkout.js';
import { CutluyError } from './cutluy.js';

const NOW = new Date('2026-12-26T10:00:00Z');
const USER = { id: 'user-1' };
const QUOTE = { ok: true, price_cents: 1499, credit_cents: 0, amount_cents: 1499, current_plan: 'basic' };

const req = (body) => new Request('https://x/functions/v1/billing/checkout', { method: 'POST', body: JSON.stringify(body) });

function makeDeps(over = {}) {
  const rows = new Map();
  return {
    enabled: true,
    now: () => NOW,
    newId: () => 'order-1',
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    getUser: vi.fn(async () => USER),
    cutluy: {
      createPayment: vi.fn(async () => ({ id: 'PU1', status: 'pending', amount: '14.99', currency: 'USD', checkout_url: 'https://cutluy.com/pay/PU1', qr_string: '000201' })),
    },
    db: {
      quote: vi.fn(async () => QUOTE),
      findReusable: vi.fn(async () => null),
      countRecent: vi.fn(async () => 0),
      insertPayment: vi.fn(async (row) => { rows.set(row.id, row); return row; }),
      updatePayment: vi.fn(async (id, patch) => { const row = { ...rows.get(id), ...patch }; rows.set(id, row); return row; }),
    },
    ...over,
  };
}

describe('handleCheckout', () => {
  it('creates a payment with CutLuy and returns its QR', async () => {
    const deps = makeDeps();
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out.status).toBe(200);
    expect(out.body.payment).toEqual({
      id: 'order-1', plan: 'pro', interval: 'month', price_cents: 1499, credit_cents: 0, amount_cents: 1499,
      status: 'pending', qr_string: '000201', checkout_url: 'https://cutluy.com/pay/PU1', period_end: null,
    });
    expect(deps.db.insertPayment).toHaveBeenCalledWith({
      id: 'order-1', user_id: 'user-1', plan_key: 'pro', interval: 'month',
      price_cents: 1499, credit_cents: 0, amount_cents: 1499, credit_from_plan: null, status: 'pending',
    });
    expect(deps.cutluy.createPayment).toHaveBeenCalledWith({
      amountCents: 1499, referenceId: 'order-1', idempotencyKey: 'order-1',
      metadata: { user_id: 'user-1', plan: 'pro', interval: 'month' },
    });
    expect(deps.db.updatePayment).toHaveBeenCalledWith('order-1', {
      cutluy_id: 'PU1', qr_string: '000201', checkout_url: 'https://cutluy.com/pay/PU1',
    });
  });

  it('is off until BILLING_ENABLED', async () => {
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), makeDeps({ enabled: false }));
    expect(out).toEqual({ status: 503, body: { error: 'billing_off' } });
  });

  it('needs a signed-in user', async () => {
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), makeDeps({ getUser: vi.fn(async () => null) }));
    expect(out.status).toBe(401);
  });

  it('refuses a bad plan or interval before asking the database', async () => {
    const deps = makeDeps();
    expect((await handleCheckout(req({ plan: 'pro', interval: 'week' }), deps)).status).toBe(400);
    expect((await handleCheckout(req({ plan: 42, interval: 'month' }), deps)).status).toBe(400);
    expect(deps.db.quote).not.toHaveBeenCalled();
  });

  it('passes a quote refusal through', async () => {
    const deps = makeDeps();
    deps.db.quote.mockResolvedValue({ ok: false, reason: 'downgrade', current_plan: 'ultra', current_period_end: '2027-01-01T00:00:00Z' });
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 409, body: { error: 'downgrade', current_plan: 'ultra', current_period_end: '2027-01-01T00:00:00Z' } });
    expect(deps.cutluy.createPayment).not.toHaveBeenCalled();
  });

  it('reuses an open QR from the last 10 minutes', async () => {
    const deps = makeDeps();
    const open = { id: 'order-0', plan_key: 'pro', interval: 'month', price_cents: 1499, credit_cents: 0, amount_cents: 1499, status: 'scanned', qr_string: 'q', checkout_url: 'https://cutluy.com/pay/PU0', period_end: null };
    deps.db.findReusable.mockResolvedValue(open);
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out.body.payment.id).toBe('order-0');
    expect(deps.db.findReusable).toHaveBeenCalledWith('user-1', 'pro', 'month', 1499, '2026-12-26T09:50:00.000Z');
    expect(deps.cutluy.createPayment).not.toHaveBeenCalled();
  });

  it('limits new QRs per user', async () => {
    const deps = makeDeps();
    deps.db.countRecent.mockResolvedValue(CHECKOUT_LIMIT);
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 429, body: { error: 'too_many' } });
    expect(deps.cutluy.createPayment).not.toHaveBeenCalled();
  });

  it('marks the payment failed and answers plainly when CutLuy refuses', async () => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockRejectedValue(new CutluyError(402, 'quota_exceeded', 'Quota used'));
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 503, body: { error: 'payments_paused' } });
    expect(deps.db.updatePayment).toHaveBeenCalledWith('order-1', { status: 'failed' });
    expect(deps.log.error).toHaveBeenCalledWith('billing: CutLuy quota used up', { status: 402, code: 'quota_exceeded' });
  });

  it.each([
    ['a non-JSON reply', null],
    ['no id', { qr_string: '000201' }],
    ['no QR', { id: 'PU1' }],
    ['a numeric id', { id: 5, qr_string: '000201' }],
  ])('marks the payment failed on a 2xx with %s', async (_name, reply) => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockResolvedValue(reply);
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 502, body: { error: 'provider_unreachable' } });
    expect(deps.db.updatePayment.mock.calls).toEqual([['order-1', { status: 'failed' }]]);
    expect(deps.log.error).toHaveBeenCalledWith('billing: CutLuy reply had no payment id or QR');
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'account_suspended'],
    [0, 'not_configured'],
  ])('logs %s %s as a configuration problem', async (status, code) => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockRejectedValue(new CutluyError(status, code));
    await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(deps.log.error).toHaveBeenCalledWith('billing: CutLuy configuration problem (key or account)', { status, code });
  });

  it('records which plan the upgrade credit came from', async () => {
    const deps = makeDeps();
    deps.db.quote.mockResolvedValue({ ok: true, price_cents: 19999, credit_cents: 920, amount_cents: 19079, current_plan: 'pro' });
    await handleCheckout(req({ plan: 'ultra', interval: 'month' }), deps);
    expect(deps.db.insertPayment).toHaveBeenCalledWith(expect.objectContaining({ credit_cents: 920, amount_cents: 19079, credit_from_plan: 'pro' }));
  });

  it.each([
    ['CutLuy refuses', (deps) => deps.cutluy.createPayment.mockRejectedValue(new CutluyError(402, 'quota_exceeded')), { status: 503, body: { error: 'payments_paused' } }],
    ['the reply is unusable', (deps) => deps.cutluy.createPayment.mockResolvedValue({}), { status: 502, body: { error: 'provider_unreachable' } }],
  ])('still answers the mapped error when %s and marking the row failed fails', async (_name, arrange, expected) => {
    const deps = makeDeps();
    arrange(deps);
    deps.db.updatePayment.mockRejectedValue(new Error('db down'));
    expect(await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps)).toEqual(expected);
    expect(deps.log.warn).toHaveBeenCalledWith('billing: could not mark the payment failed', { payment: 'order-1', code: 'db down' });
  });

  const reply = { id: 'PU1', qr_string: '000201' };

  it.each([
    ['the wrong currency', { amount: '14.99', currency: 'KHR' }],
    ['the wrong amount', { amount: '1.00', currency: 'USD' }],
    ['a wrong amount and no currency', { amount: 14.994 }],
  ])('refuses a create reply with %s', async (_name, extra) => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockResolvedValue({ ...reply, ...extra });
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 502, body: { error: 'provider_unreachable' } });
    expect(deps.db.updatePayment.mock.calls).toEqual([['order-1', { status: 'failed' }]]);
    expect(deps.log.error).toHaveBeenCalledWith(
      'billing: CutLuy create reply had the wrong amount or currency',
      { currency: extra.currency ?? null, amount: extra.amount },
    );
  });

  it.each([
    ['neither amount nor currency', {}],
    ['a matching amount and currency', { amount: 14.99, currency: 'USD' }],
  ])('accepts a create reply with %s', async (_name, extra) => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockResolvedValue({ ...reply, ...extra });
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out.status).toBe(200);
    expect(out.body.payment.qr_string).toBe('000201');
    expect(deps.log.error).not.toHaveBeenCalled();
  });

  it('honours Retry-After on 429 without retrying', async () => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockRejectedValue(new CutluyError(429, 'rate_limited', '', 12));
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 503, body: { error: 'busy', retry_after: 12 } });
    expect(deps.cutluy.createPayment).toHaveBeenCalledTimes(1);
  });
});

describe('publicPayment', () => {
  it('drops a checkout URL that is not https', () => {
    expect(publicPayment({ id: 'o', plan_key: 'pro', checkout_url: 'javascript:alert(1)' }).checkout_url).toBeNull();
  });
});
