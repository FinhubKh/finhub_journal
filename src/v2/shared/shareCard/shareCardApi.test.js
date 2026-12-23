import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../api/auth', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  getToken: () => 'tok',
  authHeaders: (t) => ({ Authorization: `Bearer ${t}` }),
  authFetch: vi.fn(),
}));

const auth = await import('../../../api/auth');
const { aggregateWeekCard, fetchShareCard } = await import('./shareCardApi.js');

describe('fetchShareCard', () => {
  beforeEach(() => { auth.authFetch.mockReset(); });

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

  it('aggregates a weekly share card from month + active day RPC calls using week-start balance', async () => {
    auth.authFetch.mockImplementation(async (_url, init) => {
      const { p_kind: kind, p_date: date } = JSON.parse(init.body);
      if (kind === 'month') {
        return {
          ok: true,
          json: async () => ({
            kind: 'month',
            days: [
              { date: '2026-12-03', pnl_usd: 100 },
              { date: '2026-12-08', pnl_usd: 250 },
              { date: '2026-12-10', pnl_usd: -50 },
              { date: '2026-12-15', pnl_usd: 400 },
            ],
          }),
        };
      }
      if (date === '2026-12-07') {
        return {
          ok: true,
          json: async () => ({
            kind: 'day',
            display_name: 'Sokha',
            account_name: 'Mentor Account',
            broker: 'ST Markets',
            denomination: 'usd',
            balance_before: 10000,
            date: '2026-12-07',
            pnl_usd: 0,
            r: null,
            trade_count: 0,
            win_rate: null,
          }),
        };
      }
      if (date === '2026-12-08') {
        return {
          ok: true,
          json: async () => ({
            kind: 'day',
            balance_before: 10000,
            date: '2026-12-08',
            pnl_usd: 250,
            r: 2.5,
            trade_count: 4,
            win_rate: 0.75,
          }),
        };
      }
      if (date === '2026-12-10') {
        return {
          ok: true,
          json: async () => ({
            kind: 'day',
            balance_before: 10250,
            date: '2026-12-10',
            pnl_usd: -50,
            r: -0.5,
            trade_count: 2,
            win_rate: 0.5,
          }),
        };
      }
      throw new Error(`unexpected call ${kind} ${date}`);
    });

    const week = await fetchShareCard({
      kind: 'week',
      accountId: 'a1',
      date: '2026-12-07',
      endDate: '2026-12-13',
    });

    expect(week).toEqual({
      kind: 'week',
      display_name: 'Sokha',
      account_name: 'Mentor Account',
      broker: 'ST Markets',
      denomination: 'usd',
      balance_before: 10000,
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      pnl_usd: 200,
      pct: 2,
      r: 2,
      trade_count: 6,
      win_rate: 0.6667,
      green_days: 1,
      red_days: 1,
      days: [
        { date: '2026-12-08', pnl_usd: 250, pct: 2.5, r: 2.5, trade_count: 4 },
        { date: '2026-12-10', pnl_usd: -50, pct: -0.5, r: -0.5, trade_count: 2 },
      ],
    });
  });

  it('handles a week with unknown balance and missing R cleanly', () => {
    const week = aggregateWeekCard({
      startDate: '2026-12-07',
      endDate: '2026-12-13',
      startDayCard: {
        display_name: null,
        account_name: 'Manual',
        denomination: 'cent',
        balance_before: null,
        date: '2026-12-07',
        pnl_usd: 100,
        r: 1.5,
        trade_count: 2,
        win_rate: 1,
      },
      dayCards: [
        { date: '2026-12-09', pnl_usd: -40, r: null, trade_count: 1, win_rate: 0 },
      ],
    });
    expect(week.balance_before).toBe(null);
    expect(week.pct).toBe(null);
    expect(week.r).toBe(null);
    expect(week.pnl_usd).toBe(60);
    expect(week.trade_count).toBe(3);
    expect(week.win_rate).toBe(0.6667);
    expect(week.denomination).toBe('cent');
  });

  it('falls back to the earliest funded active day when deposited mid-week', () => {
    const week = aggregateWeekCard({
      startDate: '2026-11-09',
      endDate: '2026-11-15',
      startDayCard: {
        display_name: 'Sokha',
        account_name: 'Mentor Account',
        denomination: 'usd',
        balance_before: null,
        date: '2026-11-09',
        pnl_usd: 0,
        r: null,
        trade_count: 0,
        win_rate: null,
      },
      dayCards: [
        { date: '2026-11-12', balance_before: 10000, pnl_usd: 400, r: 4, trade_count: 2, win_rate: 1 },
        { date: '2026-11-13', balance_before: 10400, pnl_usd: -100, r: -1, trade_count: 1, win_rate: 0 },
      ],
    });
    expect(week.balance_before).toBe(10000);
    expect(week.pnl_usd).toBe(300);
    expect(week.pct).toBe(3);
    expect(week.days[0].pct).toBe(4);
    expect(week.days[1].pct).toBe(-1);
  });
});
