import { describe, expect, it } from 'vitest';
import { BREAKDOWN_KINDS, breakdownRows } from './breakdownRows.js';

describe('BREAKDOWN_KINDS', () => {
  it('offers the same four groupings as classic', () => {
    expect(BREAKDOWN_KINDS.map((k) => k.id)).toEqual(['symbol', 'session', 'direction', 'outcome']);
  });
});

describe('breakdownRows', () => {
  it('normalises, sorts by PnL descending and scales share to the busiest group', () => {
    expect(breakdownRows([
      { name: 'EURUSD', count: '10', wr: '60', pnl: '120.5' },
      { name: 'XAUUSD', count: 20, wr: 45, pnl: -80 },
      { name: 'GBPUSD', count: 5, wr: 80, pnl: 300 },
    ])).toEqual([
      { name: 'GBPUSD', count: 5, wr: 80, pnl: 300, share: 0.25 },
      { name: 'EURUSD', count: 10, wr: 60, pnl: 120.5, share: 0.5 },
      { name: 'XAUUSD', count: 20, wr: 45, pnl: -80, share: 1 },
    ]);
  });

  it('handles missing values and empty input', () => {
    expect(breakdownRows(undefined)).toEqual([]);
    expect(breakdownRows([{ name: 'x' }])).toEqual([{ name: 'x', count: 0, wr: 0, pnl: 0, share: 0 }]);
  });
});
