import { describe, expect, it, vi } from 'vitest';
import { CutluyError, checkoutFailure, createCutluyClient, parseRetryAfter, sameAmount, toAmount } from './cutluy.js';

function reply(status, body, headers = {}) {
  return { ok: status >= 200 && status < 300, status, headers: new Headers(headers), json: async () => body };
}

describe('helpers', () => {
  it('turns cents into a CutLuy amount and back', () => {
    expect(toAmount(1499)).toBe(14.99);
    expect(toAmount(100)).toBe(1);
    expect(sameAmount('14.99', 1499)).toBe(true);
    expect(sameAmount(14.99, 1499)).toBe(true);
    expect(sameAmount('14.98', 1499)).toBe(false);
    expect(sameAmount('abc', 1499)).toBe(false);
    expect(sameAmount('14.994', 1499)).toBe(false);
    expect(sameAmount(14.9949, 1499)).toBe(false);
    expect(sameAmount('1999.99', 199999)).toBe(true);
  });
  it('reads Retry-After as seconds or a date', () => {
    expect(parseRetryAfter('7')).toBe(7);
    expect(parseRetryAfter('0')).toBe(1);
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:30 GMT', Date.parse('Wed, 21 Oct 2026 07:28:00 GMT'))).toBe(30);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('soon')).toBeNull();
  });
});

describe('createCutluyClient', () => {
  it('creates a payment with the key, amount and idempotency key', async () => {
    const fetchImpl = vi.fn(async () => reply(201, { id: 'PU1', status: 'pending', amount: '14.99', currency: 'USD', checkout_url: 'https://cutluy.com/pay/PU1', qr_string: '000201' }));
    const client = createCutluyClient({ apiKey: 'ck_live_x', fetchImpl });
    const out = await client.createPayment({ amountCents: 1499, referenceId: 'o1', idempotencyKey: 'o1', metadata: { plan: 'pro' } });
    expect(out.id).toBe('PU1');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://cutluy.com/v1/payments');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer ck_live_x');
    expect(JSON.parse(init.body)).toEqual({ amount: 14.99, reference_id: 'o1', idempotency_key: 'o1', metadata: { plan: 'pro' } });
  });

  it('reads a payment', async () => {
    const fetchImpl = vi.fn(async () => reply(200, { id: 'PU 1', status: 'paid' }));
    await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU 1');
    expect(fetchImpl.mock.calls[0][0]).toBe('https://cutluy.com/v1/payments/PU%201');
    expect(fetchImpl.mock.calls[0][1].method).toBe('GET');
  });

  it.each([
    [402, 'quota_exceeded'],
    [401, 'unauthorized'],
    [403, 'account_suspended'],
  ])('throws CutluyError for %s', async (status, code) => {
    const fetchImpl = vi.fn(async () => reply(status, { error: code, message: 'no' }));
    const err = await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err).toBeInstanceOf(CutluyError);
    expect(err.status).toBe(status);
    expect(err.code).toBe(code);
  });

  it('keeps Retry-After on 429', async () => {
    const fetchImpl = vi.fn(async () => reply(429, { error: 'rate_limited' }, { 'Retry-After': '12' }));
    const err = await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('rate_limited');
    expect(err.retryAfter).toBe(12);
  });

  it('turns a network failure into CutluyError', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const err = await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('network');
    expect(err.status).toBe(0);
  });

  it.each([['http://cutluy.com'], ['cutluy.com'], ['']])('refuses to send the key to %j', async (baseUrl) => {
    const fetchImpl = vi.fn();
    const err = await createCutluyClient({ apiKey: 'k', baseUrl, fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('not_configured');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses to call without a key', async () => {
    const fetchImpl = vi.fn();
    const err = await createCutluyClient({ apiKey: '', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('not_configured');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('checkoutFailure', () => {
  it('pauses payments on quota, auth and suspension, never leaking the message', () => {
    for (const status of [402, 401, 403]) {
      expect(checkoutFailure(new CutluyError(status, 'x', 'secret detail'))).toEqual({ status: 503, body: { error: 'payments_paused' }, level: 'error' });
    }
    expect(checkoutFailure(new CutluyError(0, 'not_configured')).body.error).toBe('payments_paused');
  });
  it('passes Retry-After on 429', () => {
    expect(checkoutFailure(new CutluyError(429, 'rate_limited', '', 9))).toEqual({ status: 503, body: { error: 'busy', retry_after: 9 }, level: 'warn' });
    expect(checkoutFailure(new CutluyError(429, 'rate_limited')).body.retry_after).toBe(30);
  });
  it('calls anything else unreachable', () => {
    expect(checkoutFailure(new CutluyError(500, 'http_500')).body.error).toBe('provider_unreachable');
    expect(checkoutFailure(new Error('x')).body.error).toBe('provider_unreachable');
  });
});
