import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../api/auth', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  getToken: () => 'tok',
  authHeaders: (t) => ({ Authorization: `Bearer ${t}` }),
  authFetch: vi.fn(),
}));

const auth = await import('../../../api/auth');
const { fetchShareCard } = await import('./shareCardApi.js');

describe('fetchShareCard', () => {
  beforeEach(() => auth.authFetch.mockReset());

  it('posts the kind and ids to the RPC and returns the JSON', async () => {
    auth.authFetch.mockResolvedValue({ ok: true, json: async () => ({ kind: 'day' }) });
    await expect(fetchShareCard({ kind: 'day', accountId: 'a1', date: '2026-11-10' })).resolves.toEqual({ kind: 'day' });
    const [url, init] = auth.authFetch.mock.calls[0];
    expect(url).toBe('https://example.supabase.co/rest/v1/rpc/get_my_share_card');
    expect(JSON.parse(init.body)).toEqual({ p_kind: 'day', p_account_id: 'a1', p_date: '2026-11-10', p_trade_id: null });
  });

  it('throws a friendly error when the request fails', async () => {
    auth.authFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    await expect(fetchShareCard({ kind: 'position', tradeId: 't1' })).rejects.toThrow("Couldn't load this card");
  });
});
