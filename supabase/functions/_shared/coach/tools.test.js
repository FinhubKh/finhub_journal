import { describe, expect, it, vi } from 'vitest';
import { createToolExecutor, toolStatusLabel } from './tools.js';

const TRADES = [
  { id: 't1', date: '2026-12-10', open_time: '2026-12-10T08:00:00Z', close_time: '2026-12-10T08:30:00Z', symbol: 'XAUUSD', direction: 'buy', session: 'london', result: 'win', pnl_usd: 150, r_value: 1.5, lot_size: 0.2 },
  { id: 't2', date: '2026-12-10', open_time: '2026-12-10T08:35:00Z', close_time: '2026-12-10T08:50:00Z', symbol: 'XAUUSD', direction: 'sell', session: 'london', result: 'loss', pnl_usd: -90, r_value: -1.0, lot_size: 0.2 },
  { id: 't3', date: '2026-12-09', open_time: '2026-12-09T14:00:00Z', close_time: '2026-12-09T14:20:00Z', symbol: 'EURUSD', direction: 'buy', session: 'new york', result: 'loss', pnl_usd: -40, r_value: -0.5, lot_size: 0.1 },
];

describe('advisor tool executor', () => {
  it('memoizes trade queries across overlapping tool calls and tracks referenced trades', async () => {
    const loadTrades = vi.fn(async (from, to) => TRADES.filter((t) => t.date >= from && t.date <= to));
    const exec = createToolExecutor({
      today: '2026-12-11',
      timeZone: 'Asia/Phnom_Penh',
      loadTrades,
      loadHighImpactEvents: vi.fn(async () => []),
      loadLatestDebriefs: vi.fn(async () => []),
      searchNotes: vi.fn(async () => []),
    });

    const ov = await exec.execute('get_account_overview', { range: '30d' });
    expect(ov.overview.net_pnl).toBe(20);
    expect(ov.overview.trades).toBe(3);

    // Same 30d window -> cached, does NOT hit loadTrades again
    const leaks = await exec.execute('get_behavioral_leaks', { range: '30d' });
    expect(leaks.trade_count).toBe(3);
    expect(loadTrades).toHaveBeenCalledTimes(1);

    const queried = await exec.execute('query_trades', { range: '30d', symbol: 'XAU', result: 'loss' });
    expect(queried.total_matching).toBe(1);
    expect(queried.trades[0].symbol).toBe('XAUUSD');
    expect(exec.getReferencedTrades().map((t) => t.id)).toEqual(['t2']);
  });

  it('produces readable status labels for every tool', () => {
    expect(toolStatusLabel('get_behavioral_leaks', { range: '30d' })).toContain('30d');
    expect(toolStatusLabel('query_trades', { symbol: 'xauusd' })).toContain('XAUUSD');
    expect(toolStatusLabel('get_pre_session_plan')).toContain('pre-session');
  });
});
