import { describe, expect, it } from 'vitest';
import { computeOverviewMetrics, dailySharpe, formatProfitFactor } from './overviewMetrics.js';

const STATS = {
  totalPnl: 1200,
  deposits: 10000,
  withdrawals: 500,
  balance: 10700,
  total: 40,
  wins: 22,
  losses: 15,
  wr: 55,
  pf: '1.8',
  expectancy: 30,
  avgR: 0.4,
  maxDD: 800,
  bestStreak: 5,
  worstStreak: 3,
};
const DAILY = [{ pnl: 100 }, { pnl: -50 }, { pnl: 150 }];

describe('dailySharpe', () => {
  it('annualises mean / sample stdev of daily PnL', () => {
    expect(dailySharpe(DAILY)).toBe(10.17);
  });

  it('is null with fewer than two days', () => {
    expect(dailySharpe([])).toBeNull();
    expect(dailySharpe([{ pnl: 5 }])).toBeNull();
    expect(dailySharpe(undefined)).toBeNull();
  });

  it('is null when every day is identical (zero variance)', () => {
    expect(dailySharpe([{ pnl: 5 }, { pnl: 5 }])).toBeNull();
  });

  it('is 0 when the mean is 0', () => {
    expect(dailySharpe([{ pnl: 10 }, { pnl: -10 }])).toBe(0);
  });
});

describe('formatProfitFactor', () => {
  it('formats finite positive values to 2 decimals', () => {
    expect(formatProfitFactor('1.8')).toBe('1.80');
    expect(formatProfitFactor(2)).toBe('2.00');
  });

  it('keeps infinity', () => {
    expect(formatProfitFactor('∞')).toBe('∞');
  });

  it('shows a dash for missing, zero or invalid values', () => {
    expect(formatProfitFactor(undefined)).toBe('—');
    expect(formatProfitFactor(0)).toBe('—');
    expect(formatProfitFactor('abc')).toBe('—');
  });
});

describe('computeOverviewMetrics', () => {
  it('derives portfolio metrics from journal stats', () => {
    const m = computeOverviewMetrics({
      stats: STATS,
      daily: DAILY,
      tradeExtremes: { bestTrade: 420, worstTrade: -180 },
    });
    expect(m).toEqual({
      totalPnl: 1200,
      deposits: 10000,
      withdrawals: 500,
      capitalBase: 10000,
      currentBalance: 10700,
      trades: 40,
      wins: 22,
      losses: 15,
      beCount: 3,
      wr: 55,
      pf: '1.8',
      pfInfinite: false,
      pfPositive: true,
      expectancy: 30,
      avgR: 0.4,
      maxDd: 800,
      maxDdPercent: 8,
      recovery: 1.5,
      sharpe: 10.17,
      bestTrade: 420,
      worstTrade: -180,
      bestStreak: 5,
      worstStreak: 3,
      tradingDays: 3,
    });
  });

  it('uses the account starting balance as capital base in account view', () => {
    const m = computeOverviewMetrics({ stats: STATS, daily: DAILY, isAccountView: true, startingBalance: 5000 });
    expect(m.capitalBase).toBe(5000);
    expect(m.maxDdPercent).toBe(16);
  });

  it('ignores the starting balance in portfolio view', () => {
    const m = computeOverviewMetrics({ stats: STATS, daily: DAILY, isAccountView: false, startingBalance: 5000 });
    expect(m.capitalBase).toBe(10000);
  });

  it('falls back to capital + PnL when the balance is unknown', () => {
    const m = computeOverviewMetrics({ stats: { totalPnl: 300, deposits: 1000 }, daily: [] });
    expect(m.currentBalance).toBe(1300);
  });

  it('treats an infinite profit factor as positive', () => {
    const m = computeOverviewMetrics({ stats: { ...STATS, pf: '∞' }, daily: DAILY });
    expect(m.pfInfinite).toBe(true);
    expect(m.pfPositive).toBe(true);
  });

  it('treats a profit factor below 1 or missing as not positive', () => {
    expect(computeOverviewMetrics({ stats: { ...STATS, pf: '0.8' }, daily: [] }).pfPositive).toBe(false);
    expect(computeOverviewMetrics({ stats: { ...STATS, pf: undefined }, daily: [] }).pfPositive).toBe(false);
  });

  it('returns zeros for empty input', () => {
    const m = computeOverviewMetrics({ stats: null, daily: null });
    expect(m.trades).toBe(0);
    expect(m.beCount).toBe(0);
    expect(m.capitalBase).toBe(0);
    expect(m.maxDdPercent).toBe(0);
    expect(m.recovery).toBe(0);
    expect(m.sharpe).toBeNull();
    expect(m.tradingDays).toBe(0);
    expect(m.bestTrade).toBe(0);
  });
});
