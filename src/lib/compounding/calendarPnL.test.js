import { describe, expect, it } from 'vitest';
import {
  aggregateTradesByDate,
  formatCalendarDaySummary,
  formatLocalDate,
  getCalendarWeekRows,
  getMonthSummaryFromTrades,
} from './calendarPnL.js';

const TRADES = [
  { date: '2026-10-31', result: 'win', actualPL: 10 },
  { date: '2026-11-02', result: 'loss', actualPL: -5.5 },
  { date: '2026-11-02', result: 'win', actualPL: 2.25 },
  { date: '2026-11-02', result: 'breakeven', actualPL: 0 },
  { date: '', result: 'win', actualPL: 99 },
];

describe('formatLocalDate', () => {
  it('formats the local calendar date', () => {
    expect(formatLocalDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(formatLocalDate(new Date(2026, 10, 27, 23, 59))).toBe('2026-11-27');
  });
});

describe('aggregateTradesByDate', () => {
  it('sums each day and skips trades without a date', () => {
    expect(aggregateTradesByDate(TRADES)).toEqual({
      '2026-10-31': { date: '2026-10-31', amount: 10, trades: 1, winTrades: 1, lossTrades: 0 },
      '2026-11-02': { date: '2026-11-02', amount: -3.25, trades: 3, winTrades: 1, lossTrades: 1 },
    });
  });
});

describe('getMonthSummaryFromTrades', () => {
  it('keeps the days of one month (month is 0-based)', () => {
    expect(Object.keys(getMonthSummaryFromTrades(TRADES, 2026, 10))).toEqual(['2026-11-02']);
    expect(Object.keys(getMonthSummaryFromTrades(TRADES, 2026, 9))).toEqual(['2026-10-31']);
  });
});

describe('formatCalendarDaySummary', () => {
  it('counts trades, wins and losses', () => {
    expect(formatCalendarDaySummary({ trades: 3, winTrades: 1, lossTrades: 1 })).toBe('3 trades · 1W / 1L');
    expect(formatCalendarDaySummary({ trades: 1, winTrades: 1, lossTrades: 0 })).toBe('1 trade · 1W / 0L');
  });
});

describe('getCalendarWeekRows', () => {
  it('pads a Sunday-first month grid to whole weeks', () => {
    const weeks = getCalendarWeekRows(2026, 10); // November 2026 starts on a Sunday
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(weeks[4]).toEqual([29, 30, null, null, null, null, null]);
    const feb = getCalendarWeekRows(2026, 1); // February 2026 starts on a Sunday too, 28 days
    expect(feb).toHaveLength(4);
    expect(getCalendarWeekRows(2026, 9)[0]).toEqual([null, null, null, null, 1, 2, 3]); // October: Thursday
  });
});
