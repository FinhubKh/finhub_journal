import { describe, expect, it } from 'vitest';
import { buildPerformanceSummary, calcMaxDrawdown, calcStreaks, clusterPositions, tradeTimeKey } from './stats.js';

describe('tradeTimeKey', () => {
  it('prefers close time, then open time, then date, then empty', () => {
    expect(tradeTimeKey({ close_time: 'c', open_time: 'o', date: 'd' })).toBe('c');
    expect(tradeTimeKey({ open_time: 'o', date: 'd' })).toBe('o');
    expect(tradeTimeKey({ date: '2026-12-10' })).toBe('2026-12-10');
    expect(tradeTimeKey({})).toBe('');
  });
});

describe('time ordering inside one day', () => {
  const at = (hour, result, pnl) => ({
    date: '2026-12-10',
    open_time: `2026-12-10T${hour}:00:00Z`,
    close_time: `2026-12-10T${hour}:30:00Z`,
    result,
    pnl_usd: pnl,
  });
  const ordered = [at('09', 'win', 100), at('10', 'loss', -50), at('11', 'loss', -50), at('12', 'loss', -50), at('13', 'win', 20)];
  const shuffled = [ordered[3], ordered[0], ordered[4], ordered[2], ordered[1]];

  it('gives the same losing streak whatever order the rows arrive in', () => {
    expect(calcStreaks(ordered).worst_loss_streak).toBe(3);
    expect(calcStreaks(shuffled)).toEqual(calcStreaks(ordered));
  });

  it('gives the same max drawdown whatever order the rows arrive in', () => {
    expect(calcMaxDrawdown(ordered)).toEqual({ usd: 150, pct: 150 });
    expect(calcMaxDrawdown(shuffled)).toEqual(calcMaxDrawdown(ordered));
  });

  it('gives the same summary when the rows come newest first (the worker keeps the newest 1,000, then re-orders)', () => {
    // sample_trades is cut by date only, so same-day rows keep the input order; the coach drops it (slimStats).
    const summary = (rows) => {
      const { sample_trades: _sample, ...rest } = buildPerformanceSummary(rows);
      return rest;
    };
    const newestFirst = [...ordered].reverse();
    expect(summary(newestFirst)).toEqual(summary(ordered));
    expect(summary(shuffled)).toEqual(summary(ordered));
  });
});

describe('clusterPositions & layered MT5 orders', () => {
  it('groups simultaneous split tickets into one logical position so streaks are not inflated', () => {
    const layeredDay = [
      // 4 layered XAUUSD buys opened within 11s and stopped out at the exact same second
      { id: '1', date: '2026-12-14', symbol: 'XAUUSD', direction: 'buy', open_time: '2026-12-14T06:58:48Z', close_time: '2026-12-14T07:25:26Z', result: 'loss', pnl_usd: -2.64, lot_size: 0.02 },
      { id: '2', date: '2026-12-14', symbol: 'XAUUSD', direction: 'buy', open_time: '2026-12-14T06:58:50Z', close_time: '2026-12-14T07:25:26Z', result: 'loss', pnl_usd: -2.60, lot_size: 0.02 },
      { id: '3', date: '2026-12-14', symbol: 'XAUUSD', direction: 'buy', open_time: '2026-12-14T06:58:59Z', close_time: '2026-12-14T07:25:26Z', result: 'loss', pnl_usd: -2.60, lot_size: 0.02 },
      { id: '4', date: '2026-12-14', symbol: 'XAUUSD', direction: 'buy', open_time: '2026-12-14T06:58:59Z', close_time: '2026-12-14T07:25:26Z', result: 'loss', pnl_usd: -2.60, lot_size: 0.02 },
      // Separate later winning sell batch
      { id: '5', date: '2026-12-14', symbol: 'XAUUSD', direction: 'sell', open_time: '2026-12-14T07:41:51Z', close_time: '2026-12-14T10:40:03Z', result: 'win', pnl_usd: 57.12, lot_size: 0.02 },
      { id: '6', date: '2026-12-14', symbol: 'XAUUSD', direction: 'sell', open_time: '2026-12-14T07:41:51Z', close_time: '2026-12-14T10:40:03Z', result: 'win', pnl_usd: 57.12, lot_size: 0.02 },
    ];
    const positions = clusterPositions(layeredDay);
    expect(positions).toHaveLength(2);
    expect(positions[0]).toMatchObject({ tickets: 4, result: 'loss', pnl_usd: -10.44, lot_size: 0.08 });
    expect(positions[1]).toMatchObject({ tickets: 2, result: 'win', pnl_usd: 114.24, lot_size: 0.04 });
    expect(calcStreaks(layeredDay).worst_loss_streak).toBe(1);
    expect(buildPerformanceSummary(layeredDay).position_count).toBe(2);
  });
});
