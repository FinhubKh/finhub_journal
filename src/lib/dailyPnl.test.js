import { describe, expect, it } from 'vitest';
import {
  dailyPnlInitial,
  dailyPnlPlaceholder,
  dayEditorLabel,
  overridesToMap,
  resolveDayTradeCount,
  toneFromPnl,
  tradeCountLabel,
  tradesSumForDay,
  validateDailyPnl,
} from './dailyPnl.js';

describe('existing helpers', () => {
  it('sums, counts, tones and maps', () => {
    expect(tradesSumForDay([{ pnl_usd: 10 }, { pnl_usd: '-2.5' }, {}])).toBe(7.5);
    expect(resolveDayTradeCount([1, 2], null)).toBe(2);
    expect(resolveDayTradeCount([1, 2], { trade_count: 5 })).toBe(5);
    expect(toneFromPnl(5, true)).toBe('win');
    expect(toneFromPnl(0, true)).toBe('be');
    expect(toneFromPnl(5, false)).toBe('none');
    expect(overridesToMap([{ date: '2026-11-03', pnl_usd: 1 }])).toEqual({ '2026-11-03': { date: '2026-11-03', pnl_usd: 1 } });
  });
});

describe('dailyPnlInitial', () => {
  it('starts blank on an empty day', () => {
    expect(dailyPnlInitial({ tradesSum: 0, tradeCount: 0, override: null })).toEqual({ pnl: '', count: '', notes: '' });
  });

  it('starts from the synced trades', () => {
    expect(dailyPnlInitial({ tradesSum: 125.456, tradeCount: 3, override: null })).toEqual({ pnl: '125.46', count: '3', notes: '' });
    expect(dailyPnlInitial({ tradesSum: 0, tradeCount: 2, override: null })).toEqual({ pnl: '0', count: '2', notes: '' });
  });

  it('prefers the override', () => {
    expect(dailyPnlInitial({
      tradesSum: 50,
      tradeCount: 2,
      override: { pnl_usd: -20, trade_count: 4, notes: 'payout' },
    })).toEqual({ pnl: '-20', count: '4', notes: 'payout' });
    expect(dailyPnlInitial({ tradesSum: 50, tradeCount: 2, override: { pnl_usd: 0, trade_count: null } }))
      .toEqual({ pnl: '0', count: '2', notes: '' });
  });
});

describe('validateDailyPnl', () => {
  it('checks in the classic order', () => {
    expect(validateDailyPnl({ pnl: ' ', count: '' })).toEqual({ error: 'Enter a PnL amount.' });
    expect(validateDailyPnl({ pnl: '5', count: '' })).toEqual({ error: 'Enter the number of trades.' });
    expect(validateDailyPnl({ pnl: 'abc', count: '1' })).toEqual({ error: 'Enter a valid PnL number.' });
    expect(validateDailyPnl({ pnl: '5', count: '-1' })).toEqual({ error: 'Trade count must be 0 or greater.' });
    expect(validateDailyPnl({ pnl: '5', count: 'x' })).toEqual({ error: 'Trade count must be 0 or greater.' });
  });

  it('returns numbers', () => {
    expect(validateDailyPnl({ pnl: '-12.5', count: '3' })).toEqual({ pnl: -12.5, tradeCount: 3 });
    expect(validateDailyPnl({ pnl: '0', count: '0' })).toEqual({ pnl: 0, tradeCount: 0 });
  });
});

describe('labels', () => {
  it('words the editor', () => {
    expect(dailyPnlPlaceholder('cent')).toBe('e.g. 12500');
    expect(dailyPnlPlaceholder('usd')).toBe('e.g. 125.50');
    expect(tradeCountLabel(1)).toBe('1 trade');
    expect(tradeCountLabel(3)).toBe('3 trades');
    expect(dayEditorLabel('2026-11-03')).toBe(new Date('2026-11-03T12:00:00').toLocaleDateString(undefined, {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    }));
  });
});
