import { describe, expect, it } from 'vitest';
import { TRADE_CSV_HEADERS, tradesCsvFilename, tradesToCsv } from './tradeExport.js';

describe('tradesToCsv', () => {
  it('writes the header row and one row per trade', () => {
    const csv = tradesToCsv([
      { date: '2024-01-02', result: 'win', r_value: 2, pnl_usd: 50, account: 'Gold', session: 'london', notes: 'clean' },
      { date: '2024-01-03', result: 'be', r_value: 0, pnl_usd: 0, account: null, session: null, notes: null },
    ]);
    expect(csv.split('\n')).toEqual([
      'Date,Result,R Value,PnL (USD),Account,Session,Notes',
      '2024-01-02,win,2,50,Gold,london,clean',
      '2024-01-03,be,,,,,',
    ]);
    expect(TRADE_CSV_HEADERS).toHaveLength(7);
  });

  it('escapes commas, quotes and formula prefixes', () => {
    const csv = tradesToCsv([{ date: '2024-01-02', result: 'loss', notes: 'late, "chased"' }, { date: 'x', notes: '=SUM(A1)' }]);
    const [, first, second] = csv.split('\n');
    expect(first.endsWith('"late, ""chased"""')).toBe(true);
    expect(second.endsWith(",'=SUM(A1)")).toBe(true);
  });
});

describe('negative numbers', () => {
  it('stay numeric (no formula-guard quote)', () => {
    const [, row] = tradesToCsv([{ date: '2024-01-02', result: 'loss', r_value: -1, pnl_usd: -50.25 }]).split('\n');
    expect(row).toBe('2024-01-02,loss,-1,-50.25,,,');
  });

  it('still guard text that starts with a minus', () => {
    const [, row] = tradesToCsv([{ date: 'x', notes: '-cmd' }]).split('\n');
    expect(row.endsWith(",'-cmd")).toBe(true);
  });
});

describe('tradesCsvFilename', () => {
  it('uses the ISO date', () => {
    expect(tradesCsvFilename(new Date('2024-03-05T10:00:00Z'))).toBe('nxuu-trades-2024-03-05.csv');
  });
});
