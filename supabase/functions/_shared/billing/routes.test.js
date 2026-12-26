import { describe, expect, it, vi } from 'vitest';
import { handleBillingRequest } from './routes.js';

const post = (path, headers = {}) => new Request(`https://x.supabase.co/functions/v1/billing/${path}`, { method: 'POST', headers, body: '{}' });

function makeDeps(over = {}) {
  return {
    enabled: false,
    syncSecret: 'sync-secret',
    secret: '',
    now: () => new Date('2026-12-26T10:00:00Z'),
    nowSeconds: () => 1_800_000_000,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    db: { claimDueEvents: vi.fn(async () => []), claimOpenPayments: vi.fn(async () => []) },
    ...over,
  };
}

describe('handleBillingRequest', () => {
  it('routes checkout and webhook', async () => {
    expect((await handleBillingRequest(post('checkout'), makeDeps())).body).toEqual({ error: 'billing_off' });
    expect((await handleBillingRequest(post('webhook'), makeDeps())).status).toBe(401);
  });

  it('runs the sweep only with the sync secret', async () => {
    const deps = makeDeps();
    expect((await handleBillingRequest(post('sweep'), deps)).status).toBe(401);
    expect((await handleBillingRequest(post('sweep', { 'x-sync-secret': 'wrong-secret' }), deps)).status).toBe(401);
    const ok = await handleBillingRequest(post('sweep', { 'x-sync-secret': 'sync-secret' }), deps);
    expect(ok).toEqual({ status: 200, body: { claimed: 0, done: 0, reconciled: 0 } });
  });

  it('answers 404 and 405', async () => {
    expect((await handleBillingRequest(post('nope'), makeDeps())).status).toBe(404);
    const get = new Request('https://x.supabase.co/functions/v1/billing/checkout');
    expect((await handleBillingRequest(get, makeDeps())).status).toBe(405);
  });
});
