import { describe, expect, it } from 'vitest';
import {
  buildDailyProfit,
  buildDrawdownSeries,
  buildEquityCurve,
  buildMonthlyProfit,
  buildWinLossDistribution,
} from './analytics.js';

const TRADES = [
  { tradeNumber: 1, date: '2026-10-30', result: 'win', actualPL: 10, balanceAfter: 110 },
  { tradeNumber: 2, date: '2026-11-02', result: 'loss', actualPL: -5.5, balanceAfter: 104.5 },
  { tradeNumber: 3, date: '2026-11-02', result: 'breakeven', actualPL: 0, balanceAfter: 104.5 },
  { tradeNumber: 4, date: '2026-11-03', result: 'win', actualPL: 10.45, balanceAfter: 114.95 },
];

describe('buildEquityCurve', () => {
  it('starts at the starting balance', () => {
    expect(buildEquityCurve(100, TRADES)).toEqual([
      { label: 'Start', balance: 100, tradeNumber: 0 },
      { label: '#1', balance: 110, tradeNumber: 1 },
      { label: '#2', balance: 104.5, tradeNumber: 2 },
      { label: '#3', balance: 104.5, tradeNumber: 3 },
      { label: '#4', balance: 114.95, tradeNumber: 4 },
    ]);
  });
});

describe('buildDrawdownSeries', () => {
  it('measures each balance against the running peak', () => {
    expect(buildDrawdownSeries(100, TRADES).map((p) => [p.label, p.drawdown, p.drawdownPercent])).toEqual([
      ['Start', 0, 0],
      ['#1', 0, 0],
      ['#2', 5.5, 5],
      ['#3', 5.5, 5],
      ['#4', 0, 0],
    ]);
  });
});

describe('buildWinLossDistribution', () => {
  it('counts each result', () => {
    expect(buildWinLossDistribution(TRADES)).toEqual([
      { name: 'Wins', value: 2, color: '#7c3aed' },
      { name: 'Losses', value: 1, color: '#e11d48' },
      { name: 'Breakeven', value: 1, color: '#a1a1aa' },
    ]);
  });
});

describe('daily and monthly profit', () => {
  it('sums PL per day and per month, oldest first', () => {
    expect(buildDailyProfit(TRADES)).toEqual([
      { period: '2026-10-30', profit: 10, trades: 1 },
      { period: '2026-11-02', profit: -5.5, trades: 2 },
      { period: '2026-11-03', profit: 10.45, trades: 1 },
    ]);
    expect(buildMonthlyProfit(TRADES)).toEqual([
      { period: '2026-10', profit: 10, trades: 1 },
      { period: '2026-11', profit: 4.95, trades: 3 },
    ]);
    expect(buildDailyProfit([])).toEqual([]);
  });
});
