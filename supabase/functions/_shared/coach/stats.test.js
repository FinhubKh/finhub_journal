import { describe, expect, it } from 'vitest';
import { calcMaxDrawdown, calcStreaks, tradeTimeKey } from './stats.js';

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
});
