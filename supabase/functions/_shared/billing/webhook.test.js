import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { handleWebhook } from './webhook.js';

const SECRET = 'whsec_test';
const NOW = 1_800_000_000;

function request(body, { secret = SECRET, t = NOW, event = 'payment.completed', signature } = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const v1 = signature ?? createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return new Request('https://x.supabase.co/functions/v1/billing/webhook', {
    method: 'POST',
    headers: { 'X-CutLuy-Event': event, 'X-CutLuy-Signature': `t=${t},v1=${v1}` },
    body: raw,
  });
}

function makeDeps(over = {}) {
  return {
    secret: SECRET,
    nowSeconds: () => NOW,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    saveEvent: vi.fn(async (evt) => ({ id: 1, attempts: 0, ...evt })),
    runEvent: vi.fn(async () => ({ done: true })),
    db: { reopenEvent: vi.fn(async () => null) },
    ...over,
  };
}

describe('handleWebhook', () => {
  it('verifies, stores, answers 200 and processes in the background', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request({ data: { id: 'PU1' } }), deps);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ ok: true });
    expect(deps.saveEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: 'payment.completed', body: { data: { id: 'PU1' } } });
    await out.background;
    expect(deps.runEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 1, cutluy_id: 'PU1' }));
  });

  it('checks the exact bytes it received (whitespace included)', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request('{ "data" : { "id" : "PU1" } }'), deps);
    expect(out.status).toBe(200);
  });

  it('rejects a bad signature before reading the body as JSON', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request('not json', { signature: 'a'.repeat(64) }), deps);
    expect(out).toEqual({ status: 401, body: { error: 'bad_signature' } });
    expect(deps.saveEvent).not.toHaveBeenCalled();
  });

  it('rejects an old delivery', async () => {
    const out = await handleWebhook(request({ data: { id: 'PU1' } }, { t: NOW - 301 }), makeDeps());
    expect(out.status).toBe(401);
  });

  it('answers a repeat delivery without processing it again', async () => {
    const deps = makeDeps({ saveEvent: vi.fn(async () => null) });
    const out = await handleWebhook(request({ data: { id: 'PU1' } }), deps);
    expect(out).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect(deps.runEvent).not.toHaveBeenCalled();
  });

  it('reopens a closed completed event when it is delivered again', async () => {
    const deps = makeDeps({ saveEvent: vi.fn(async () => null) });
    deps.db.reopenEvent.mockResolvedValue({ id: 7 });
    const out = await handleWebhook(request({ data: { id: 'PU1' } }), deps);
    expect(out).toEqual({ status: 200, body: { ok: true, reopened: true } });
    expect(deps.db.reopenEvent).toHaveBeenCalledWith('PU1');
  });

  it('reopens nothing for a repeat of another kind of event', async () => {
    const deps = makeDeps({ saveEvent: vi.fn(async () => null) });
    await handleWebhook(request({ data: { id: 'PU1' } }, { event: 'payment.expired' }), deps);
    expect(deps.db.reopenEvent).not.toHaveBeenCalled();
  });

  it('ignores event types it does not know', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request({ data: { id: 'PU1' } }, { event: 'payment.refunded' }), deps);
    expect(out).toEqual({ status: 200, body: { ok: true, ignored: true } });
    expect(deps.saveEvent).not.toHaveBeenCalled();
  });

  it('trusts the event named in the signed body over the unsigned header', async () => {
    const deps = makeDeps();
    const body = { event: 'payment.scanned', data: { id: 'PU1' } };
    await handleWebhook(request(body, { event: 'payment.completed' }), deps);
    expect(deps.saveEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: 'payment.scanned', body });
  });

  it('skips a body field that is not an event name and uses the header', async () => {
    const deps = makeDeps();
    const body = { type: 'payment', data: { id: 'PU1' } };
    await handleWebhook(request(body, { event: 'payment.completed' }), deps);
    expect(deps.saveEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: 'payment.completed', body });
  });

  it('ignores a delivery with no known event name anywhere', async () => {
    const deps = makeDeps();
    const body = { event: 'refund.created', type: 'payment', data: { id: 'PU1' } };
    const out = await handleWebhook(request(body, { event: 'payment.refunded' }), deps);
    expect(out).toEqual({ status: 200, body: { ok: true, ignored: true } });
    expect(deps.saveEvent).not.toHaveBeenCalled();
  });

  it('answers 200 to a signed body without a payment id, and logs it', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request({ event: 'payment.completed', data: {} }), deps);
    expect(out).toEqual({ status: 200, body: { ok: false, ignored: true } });
    expect(deps.log.error).toHaveBeenCalledWith('billing: webhook without a payment id', { event: 'payment.completed' });
  });

  it.each([['payment.completed'], ['payment.scanned'], ['payment.expired'], ['payment.failed']])(
    'takes %s from the signed body alone',
    async (name) => {
      const deps = makeDeps();
      const body = { event: name, data: { id: 'PU1' } };
      await handleWebhook(request(body, { event: '' }), deps);
      expect(deps.saveEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: name, body });
    },
  );

  it('answers 200 to a signed body that is not JSON, so it is not redelivered', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request('not json'), deps);
    expect(out).toEqual({ status: 200, body: { ok: false, ignored: true } });
    expect(deps.log.error).toHaveBeenCalledWith('billing: webhook body is not JSON');
    expect(deps.saveEvent).not.toHaveBeenCalled();
  });

  it('rejects when the event cannot be stored', async () => {
    const deps = makeDeps({ saveEvent: vi.fn(async () => { throw new Error('db down'); }) });
    await expect(handleWebhook(request({ data: { id: 'PU1' } }), deps)).rejects.toThrow('db down');
  });
});
