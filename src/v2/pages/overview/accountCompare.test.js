import { describe, expect, it } from 'vitest';
import { compareRows } from './accountCompare.js';

const accounts = [{ id: 'c', pnl_denomination: 'cent' }, { id: 'u' }, { id: 'l' }];
const stats = [
  { account_id: 'c', trade_count: 10, wins: 8, losses: 2, total_pnl: 5000 },
  { account_id: 'u', trade_count: 4, wins: 2, losses: 2, total_pnl: 200 },
  { account_id: 'l', trade_count: 20, wins: 5, losses: 15, total_pnl: -100 },
];
const ids = (sort) => compareRows(stats, accounts, sort).map((r) => r.account.id);

describe('compareRows', () => {
  it('ranks and scales cent accounts in USD', () => {
    const rows = compareRows(stats, accounts);
    expect(rows.map((r) => r.account.id)).toEqual(['u', 'c', 'l']);
    expect(rows[1]).toMatchObject({ usd: 50, pnl: 5000, avg: 5, share: 0.25, wins: 8, losses: 2 });
    expect(rows[2].share).toBe(0.5);
  });
  it('sorts by each measure', () => {
    expect(ids('wr')).toEqual(['c', 'u', 'l']);
    expect(ids('avg')).toEqual(['u', 'c', 'l']);
    expect(ids('tradeCount')).toEqual(['l', 'c', 'u']);
  });
  it('handles empty data', () => {
    expect(compareRows(null, null)).toEqual([]);
  });
});
