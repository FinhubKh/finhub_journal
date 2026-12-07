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
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(JSON.parse(init.body)).toEqual({ p_kind: 'day', p_account_id: 'a1', p_date: '2026-11-10', p_trade_id: null });
  });

  it('sends the trade id for a position card', async () => {
    auth.authFetch.mockResolvedValue({ ok: true, json: async () => ({ kind: 'position' }) });
    await fetchShareCard({ kind: 'position', tradeId: 't1' });
    expect(JSON.parse(auth.authFetch.mock.calls[0][1].body)).toEqual({
      p_kind: 'position', p_account_id: null, p_date: null, p_trade_id: 't1',
    });
  });

  it('throws a friendly error and keeps the server message as the cause', async () => {
    auth.authFetch.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ code: 'P0001', message: 'not your trade' }),
    });
    const err = await fetchShareCard({ kind: 'position', tradeId: 't1' }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("Couldn't load this card");
    expect(err.cause).toBeInstanceOf(Error);
    expect(err.cause.message).toBe('not your trade');
  });

  it('still throws the friendly error when the failed response has no body', async () => {
    auth.authFetch.mockResolvedValue({ ok: false, status: 502, text: async () => '' });
    await expect(fetchShareCard({ kind: 'month', accountId: 'a1', date: '2026-11-01' })).rejects.toThrow("Couldn't load this card");
  });
});
