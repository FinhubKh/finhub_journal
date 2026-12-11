import { describe, expect, it } from 'vitest';
import { buildPerformanceSummary, calcMaxDrawdown, calcStreaks, tradeTimeKey } from './stats.js';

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
