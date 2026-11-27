import { describe, expect, it } from 'vitest';
import { portfolioBreakdownRows } from './portfolioBreakdown.js';

const accounts = [
  { id: 'a', name: 'A', pnl_denomination: 'cent' },
  { id: 'b', name: 'B' },
  { id: 'c', name: 'C' },
];

describe('portfolioBreakdownRows', () => {
  it('keeps known accounts with trades, best PnL first', () => {
    const rows = portfolioBreakdownRows([
      { account_id: 'a', trade_count: 4, wins: 3, total_pnl: '12.5' },
      { account_id: 'b', trade_count: '3', wins: 1, total_pnl: 40 },
      { account_id: 'c', trade_count: 0, wins: 0, total_pnl: 99 },
      { account_id: 'gone', trade_count: 9, wins: 9, total_pnl: 1 },
    ], accounts);
    expect(rows.map((r) => [r.account.id, r.tradeCount, r.wr, r.pnl, r.denomination])).toEqual([
      ['b', 3, 33, 40, 'usd'],
      ['a', 4, 75, 12.5, 'cent'],
    ]);
  });

  it('handles missing lists', () => {
    expect(portfolioBreakdownRows(null, null)).toEqual([]);
    expect(portfolioBreakdownRows([{ account_id: 'a', trade_count: 2 }], accounts)[0]).toMatchObject({ wr: 0, pnl: 0 });
  });
});
