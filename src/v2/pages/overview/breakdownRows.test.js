import { describe, expect, it } from 'vitest';
import { BREAKDOWN_KINDS, breakdownRows } from './breakdownRows.js';

describe('BREAKDOWN_KINDS', () => {
  it('offers the same four groupings as classic', () => {
    expect(BREAKDOWN_KINDS.map((k) => k.id)).toEqual(['symbol', 'session', 'direction', 'outcome']);
  });
});

describe('breakdownRows', () => {
  it('normalises, sorts by PnL descending and scales share to the largest absolute PnL', () => {
    expect(breakdownRows([
      { name: 'EURUSD', count: '10', wr: '60', pnl: '120.5' },
      { name: 'XAUUSD', count: 20, wr: 45, pnl: -80 },
      { name: 'GBPUSD', count: 5, wr: 80, pnl: 300 },
    ])).toEqual([
      { name: 'GBPUSD', count: 5, wr: 80, pnl: 300, share: 1, lowWinRate: false },
      { name: 'EURUSD', count: 10, wr: 60, pnl: 120.5, share: 120.5 / 300, lowWinRate: false },
      { name: 'XAUUSD', count: 20, wr: 45, pnl: -80, share: 80 / 300, lowWinRate: false },
    ]);
  });

  it('flags a low win rate only with enough trades', () => {
    expect(breakdownRows([{ name: 'XAUUSD.r', count: 427, wr: 2, pnl: 44.04 }])[0].lowWinRate).toBe(true);
    expect(breakdownRows([{ name: 'XAUUSD', count: 19, wr: 2, pnl: 10 }])[0].lowWinRate).toBe(false);
    expect(breakdownRows([{ name: 'XAUUSD', count: 20, wr: 10, pnl: 10 }])[0].lowWinRate).toBe(true);
    expect(breakdownRows([{ name: 'XAUUSD', count: 20, wr: 11, pnl: 10 }])[0].lowWinRate).toBe(false);
  });

  it('uses share 0 when every pnl is 0', () => {
    expect(breakdownRows([{ name: 'EURUSD', count: 4, wr: 50, pnl: 0 }])[0].share).toBe(0);
  });

  it('handles missing values and empty input', () => {
    expect(breakdownRows(undefined)).toEqual([]);
    expect(breakdownRows([{ name: 'x' }])).toEqual([{ name: 'x', count: 0, wr: 0, pnl: 0, share: 0, lowWinRate: false }]);
  });
});
