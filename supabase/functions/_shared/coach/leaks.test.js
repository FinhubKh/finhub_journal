import { describe, expect, it } from 'vitest';
import { currenciesForSymbol, detectBehavioralLeaks } from './leaks.js';

function mkTrade(i, over = {}) {
  return {
    id: `t-${i}`,
    date: '2026-12-10',
    symbol: 'XAUUSD',
    direction: 'buy',
    result: 'win',
    pnl_usd: 50,
    lot_size: 0.1,
    open_time: `2026-12-10T${String(9 + i).padStart(2, '0')}:00:00Z`,
    close_time: `2026-12-10T${String(9 + i).padStart(2, '0')}:10:00Z`,
    ...over,
  };
}

describe('currenciesForSymbol', () => {
  it('maps FX pairs, metals, and US indices accurately', () => {
    expect(currenciesForSymbol('XAUUSDm')).toEqual(['USD']);
    expect(currenciesForSymbol('EURJPY.r')).toEqual(['EUR', 'JPY']);
    expect(currenciesForSymbol('USTEC')).toEqual(['USD']);
    expect(currenciesForSymbol('NAS100')).toEqual(['USD']);
    expect(currenciesForSymbol('US30c')).toEqual(['USD']);
    expect(currenciesForSymbol('')).toEqual([]);
  });
});

describe('detectBehavioralLeaks', () => {
  it('flags revenge trades opened within 10 minutes of a loss and post-loss lot spikes', () => {
    const trades = [
      mkTrade(1, { result: 'loss', pnl_usd: -80, lot_size: 0.1, open_time: '2026-12-10T10:00:00Z', close_time: '2026-12-10T10:15:00Z' }),
      mkTrade(2, { result: 'loss', pnl_usd: -160, lot_size: 0.25, open_time: '2026-12-10T10:20:00Z', close_time: '2026-12-10T10:35:00Z' }),
      mkTrade(3, { result: 'win', pnl_usd: 60, lot_size: 0.1, open_time: '2026-12-10T14:00:00Z', close_time: '2026-12-10T14:20:00Z' }),
    ];
    const leaks = detectBehavioralLeaks(trades);
    expect(leaks.revenge_trades).toEqual({
      count: 1,
      pnl: -160,
      oversized_count: 1,
      trade_ids: ['t-2'],
    });
    expect(leaks.lot_spikes).toEqual({
      count: 1,
      pnl: -160,
      max_multiple: 2.5,
      trade_ids: ['t-2'],
    });
    expect(leaks.alerts.some((a) => a.kind === 'revenge')).toBe(true);
    expect(leaks.alerts.some((a) => a.kind === 'lot_spike')).toBe(true);
  });

  it('detects overtrading drag after trade #3 in a session', () => {
    const trades = [
      mkTrade(1, { result: 'win', pnl_usd: 120 }),
      mkTrade(2, { result: 'win', pnl_usd: 150 }),
      mkTrade(3, { result: 'win', pnl_usd: 90 }),
      mkTrade(4, { result: 'loss', pnl_usd: -200 }),
      mkTrade(5, { result: 'loss', pnl_usd: -250 }),
    ];
    const leaks = detectBehavioralLeaks(trades);
    expect(leaks.overtrading).toEqual({
      high_volume_days: 1,
      threshold: 3,
      first_bucket: { trades: 3, pnl: 360, win_rate: 100 },
      after_bucket: { trades: 2, pnl: -450, win_rate: 0 },
      is_drag: true,
    });
    expect(leaks.alerts.some((a) => a.kind === 'overtrading')).toBe(true);
  });

  it('detects hold-time asymmetry when losers are held much longer than winners', () => {
    const trades = [
      mkTrade(1, { result: 'win', open_time: '2026-12-10T08:00:00Z', close_time: '2026-12-10T08:10:00Z' }),
      mkTrade(2, { result: 'win', open_time: '2026-12-10T09:00:00Z', close_time: '2026-12-10T09:10:00Z' }),
      mkTrade(3, { result: 'loss', pnl_usd: -40, open_time: '2026-12-10T10:00:00Z', close_time: '2026-12-10T10:45:00Z' }),
      mkTrade(4, { result: 'loss', pnl_usd: -60, open_time: '2026-12-10T12:00:00Z', close_time: '2026-12-10T13:05:00Z' }),
    ];
    const leaks = detectBehavioralLeaks(trades);
    expect(leaks.hold_time).toMatchObject({
      avg_win_min: 10,
      avg_loss_min: 55,
      ratio: 5.5,
      is_asymmetric: true,
    });
    expect(leaks.alerts.some((a) => a.kind === 'hold_time')).toBe(true);
  });

  it('detects high-impact economic calendar collisions within ±15m for matching currency', () => {
    const trades = [
      mkTrade(1, { symbol: 'XAUUSD', result: 'loss', pnl_usd: -190, open_time: '2026-12-10T13:34:00Z', close_time: '2026-12-10T13:50:00Z' }),
      mkTrade(2, { symbol: 'EURGBP', result: 'loss', pnl_usd: -50, open_time: '2026-12-10T13:34:00Z', close_time: '2026-12-10T13:50:00Z' }),
    ];
    const events = [
      { currency: 'USD', title: 'Core CPI m/m', impact: 'high', all_day: false, starts_at: '2026-12-10T13:30:00Z' },
      { currency: 'USD', title: 'Minor Speech', impact: 'low', all_day: false, starts_at: '2026-12-10T13:32:00Z' },
    ];
    const leaks = detectBehavioralLeaks(trades, events);
    expect(leaks.news_collisions).toEqual({
      window_minutes: 15,
      count: 1,
      wins: 0,
      losses: 1,
      pnl: -190,
      events: [{ currency: 'USD', title: 'Core CPI m/m', count: 1, pnl: -190 }],
    });
    expect(leaks.alerts.some((a) => a.kind === 'news' && a.label.includes('Core CPI'))).toBe(true);
  });

  it('returns null on empty input', () => {
    expect(detectBehavioralLeaks([])).toBeNull();
  });
});
