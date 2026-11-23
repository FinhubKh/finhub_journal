import { describe, expect, it } from 'vitest';
import {
  backtestCurrency,
  backtestHasUpload,
  backtestMeta,
  backtestRowView,
  buildUploadPayload,
  computeBacktestMetrics,
  formatBacktestPf,
  maxDrawdownFromDaily,
  sortByPnl,
  sortNewest,
  tradesForDay,
} from './backtestView.js';

const ROW = {
  id: 'b1',
  name: 'Run 1',
  currency: 'usd',
  report_symbol: 'XAUUSD',
  range_from: '2024-01-02',
  range_to: '2024-06-28',
  total_pnl: '1250.5',
  trade_count: 40,
  wins: 22,
  losses: 15,
  be_count: 3,
  profit_factor: '1.62',
  is_public: false,
  created_at: '2024-07-01T10:00:00Z',
  source_html: JSON.stringify({
    symbol: [{ name: 'XAUUSD', count: 40, wr: 55, pnl: 1250.5 }],
    session: [{ name: 'london', count: 25, wr: 60, pnl: 900 }],
    initialDeposit: 10000,
    maxDdAmount: 600,
    maxDdPercent: 5.2,
    sharpeRatio: 1.8,
    recoveryFactor: 2.08,
    maxTradeProfit: 310,
    largestLoss: -150,
    maxConsWins: 6,
    maxConsLosses: 3,
    trades: [
      { date: '2024-01-02', time: '15:30', pnl_usd: 20 },
      { date: '2024-01-02', time: '09:10', pnl_usd: -5 },
      { date: '2024-01-03', time: '10:00', pnl_usd: 7 },
    ],
  }),
};

const EMPTY_ROW = {
  id: 'b2',
  name: 'Fresh',
  currency: 'cent',
  total_pnl: 0,
  trade_count: 0,
  wins: 0,
  losses: 0,
  be_count: 0,
  profit_factor: null,
  created_at: '2024-08-01T00:00:00Z',
};

describe('backtestCurrency', () => {
  it('is cent only for cent rows', () => {
    expect(backtestCurrency({ currency: 'cent' })).toBe('cent');
    expect(backtestCurrency({ currency: 'usd' })).toBe('usd');
    expect(backtestCurrency({ currency: 'USC' })).toBe('usd');
    expect(backtestCurrency(null)).toBe('usd');
  });
});

describe('backtestHasUpload', () => {
  it('needs a range and at least one trade', () => {
    expect(backtestHasUpload(ROW)).toBe(true);
    expect(backtestHasUpload(EMPTY_ROW)).toBe(false);
    expect(backtestHasUpload({ range_from: '2024-01-01', range_to: '2024-02-01', trade_count: 0 })).toBe(false);
  });
});

describe('sorting', () => {
  it('sorts newest first without mutating the input', () => {
    const input = [ROW, EMPTY_ROW];
    expect(sortNewest(input).map((r) => r.id)).toEqual(['b2', 'b1']);
    expect(input.map((r) => r.id)).toEqual(['b1', 'b2']);
  });

  it('ranks by net PnL, highest first', () => {
    expect(sortByPnl([EMPTY_ROW, ROW]).map((r) => r.id)).toEqual(['b1', 'b2']);
    expect(sortByPnl(undefined)).toEqual([]);
  });
});

describe('backtestRowView', () => {
  it('describes an uploaded strategy', () => {
    expect(backtestRowView(ROW)).toMatchObject({
      id: 'b1',
      name: 'Run 1',
      symbol: 'XAUUSD',
      range: '2024-01-02 → 2024-06-28',
      hasUpload: true,
      currency: 'usd',
      pnl: 1250.5,
      pnlTone: 'good',
      trades: 40,
      winRate: '55.0',
      winRateTone: 'good',
      record: '22W / 15L',
      pf: '1.62',
      pfTone: 'good',
    });
  });

  it('describes a strategy without a report', () => {
    expect(backtestRowView(EMPTY_ROW)).toMatchObject({
      symbol: 'No symbol',
      range: '',
      hasUpload: false,
      currency: 'cent',
      winRate: '0.0',
      pf: 'N/A',
      pfTone: 'neutral',
    });
  });

  it('tones the profit factor', () => {
    expect(backtestRowView({ ...ROW, profit_factor: 1.2 }).pfTone).toBe('warn');
    expect(backtestRowView({ ...ROW, profit_factor: 0.8 }).pfTone).toBe('bad');
    expect(backtestRowView({ ...ROW, profit_factor: undefined }).pf).toBe('N/A');
  });

  it('tones the profit factor on the rounded value shown', () => {
    expect(backtestRowView({ ...ROW, profit_factor: 1.499 })).toMatchObject({ pf: '1.50', pfTone: 'good' });
  });
});

describe('formatBacktestPf', () => {
  it('formats, shows infinity, or a dash', () => {
    expect(formatBacktestPf('1.5', false)).toBe('1.50');
    expect(formatBacktestPf(null, true)).toBe('∞');
    expect(formatBacktestPf(null, false)).toBe('—');
    expect(formatBacktestPf(0, false)).toBe('—');
    expect(formatBacktestPf('abc', false)).toBe('—');
  });
});

describe('backtestMeta', () => {
  it('returns null without a row', () => {
    expect(backtestMeta(null)).toBeNull();
  });

  it('reads the row and the stored payload', () => {
    const meta = backtestMeta(ROW);
    expect(meta).toMatchObject({
      name: 'Run 1',
      symbol: 'XAUUSD',
      currency: 'usd',
      rangeFrom: '2024-01-02',
      rangeTo: '2024-06-28',
      totalPnl: 1250.5,
      tradeCount: 40,
      wins: 22,
      losses: 15,
      beCount: 3,
      wr: 55,
      profitFactor: '1.62',
      profitFactorInfinite: false,
    });
    expect(meta.breakdown.initialDeposit).toBe(10000);
    expect(meta.breakdown.trades).toBeUndefined();
    expect(meta.trades).toHaveLength(3);
  });

  it('flags an infinite profit factor (wins, no losses)', () => {
    const meta = backtestMeta({ ...EMPTY_ROW, trade_count: 5, wins: 5, losses: 0, profit_factor: null });
    expect(meta.profitFactorInfinite).toBe(true);
  });

  it('falls back to an empty breakdown', () => {
    const meta = backtestMeta(EMPTY_ROW);
    expect(meta.breakdown).toEqual({ symbol: [], session: [] });
    expect(meta.trades).toEqual([]);
  });
});

describe('maxDrawdownFromDaily', () => {
  it('measures the deepest peak-to-trough drop', () => {
    const daily = [{ pnl: 100 }, { pnl: -30 }, { pnl: 50 }, { pnl: -200 }, { pnl: 10 }];
    expect(maxDrawdownFromDaily(daily)).toBe(200);
    expect(maxDrawdownFromDaily([])).toBe(0);
    expect(maxDrawdownFromDaily(undefined)).toBe(0);
  });
});

describe('computeBacktestMetrics', () => {
  it('uses the values reported by MT5', () => {
    const daily = [{ date: '2024-01-02', pnl: 15 }, { date: '2024-01-03', pnl: 7 }];
    expect(computeBacktestMetrics(backtestMeta(ROW), daily)).toMatchObject({
      totalPnl: 1250.5,
      trades: 40,
      wins: 22,
      losses: 15,
      beCount: 3,
      wr: 55,
      pfText: '1.62',
      pfPositive: true,
      expectancy: 31.2625,
      initialDeposit: 10000,
      endingBalance: 11250.5,
      maxDd: 600,
      maxDdPercent: 5.2,
      sharpe: 1.8,
      recovery: 2.08,
      bestTrade: 310,
      worstTrade: -150,
      bestStreak: 6,
      worstStreak: 3,
      tradingDays: 2,
    });
  });

  it('falls back to the daily curve when the report has no extras', () => {
    const row = {
      ...ROW,
      source_html: null,
      total_pnl: 300,
      trade_count: 4,
      wins: 3,
      losses: 1,
      be_count: 0,
      profit_factor: '3',
    };
    const daily = [{ pnl: 100 }, { pnl: -50 }, { pnl: 250 }];
    expect(computeBacktestMetrics(backtestMeta(row), daily)).toMatchObject({
      maxDd: 50,
      maxDdPercent: 0,
      sharpe: null,
      recovery: 6,
      bestTrade: 0,
      initialDeposit: 0,
      endingBalance: 300,
    });
  });

  it('derives the drawdown percent from the deposit when MT5 did not report one', () => {
    const row = { ...ROW, source_html: JSON.stringify({ initialDeposit: 1000, maxDdAmount: 50 }) };
    expect(computeBacktestMetrics(backtestMeta(row), []).maxDdPercent).toBe(5);
  });

  it('keeps a reported zero drawdown instead of recomputing it', () => {
    const row = { ...ROW, source_html: JSON.stringify({ maxDdAmount: 0 }) };
    expect(computeBacktestMetrics(backtestMeta(row), [{ pnl: 100 }, { pnl: -80 }]).maxDd).toBe(0);
  });

  it('tones the profit factor on its rounded value', () => {
    const row = { ...ROW, profit_factor: 0.996 };
    expect(computeBacktestMetrics(backtestMeta(row), [])).toMatchObject({ pfText: '1.00', pfPositive: true });
  });

  it('copes with no strategy', () => {
    expect(computeBacktestMetrics(null, [])).toMatchObject({
      trades: 0,
      expectancy: 0,
      pfText: '—',
      pfPositive: false,
      tradingDays: 0,
    });
  });
});

describe('buildUploadPayload', () => {
  it('maps a parsed preview to the save payload', () => {
    const preview = {
      currency: 'usd',
      currencyRaw: 'USD',
      symbol: 'EURUSD',
      rangeFrom: '2024-01-01',
      rangeTo: '2024-02-01',
      totalPnl: 50,
      tradeCount: 3,
      wins: 2,
      losses: 1,
      beCount: 0,
      profitFactor: 2,
      profitFactorInfinite: false,
      daily: [{ date: '2024-01-01' }],
    };
    expect(buildUploadPayload(preview, '<html>')).toEqual({
      currency: 'usd',
      reportMeta: {
        symbol: 'EURUSD',
        rangeFrom: '2024-01-01',
        rangeTo: '2024-02-01',
        totalPnl: 50,
        tradeCount: 3,
        wins: 2,
        losses: 1,
        beCount: 0,
        profitFactor: 2,
        profitFactorInfinite: false,
        breakdown: { symbol: [], session: [] },
        trades: [],
      },
      dailyRows: [{ date: '2024-01-01' }],
      sourceHtml: '<html>',
    });
  });
});

describe('tradesForDay', () => {
  it('returns that day’s trades sorted by time', () => {
    const trades = backtestMeta(ROW).trades;
    expect(tradesForDay(trades, '2024-01-02').map((t) => t.time)).toEqual(['09:10', '15:30']);
    expect(tradesForDay(undefined, '2024-01-02')).toEqual([]);
  });
});
