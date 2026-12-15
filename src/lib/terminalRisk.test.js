import { describe, expect, it } from 'vitest';
import { calcRiskPosition, findNewsGuard, normalizeSymbolCore, snapVolumeDown, symbolMatchesChart } from './terminalRisk';

describe('symbolMatchesChart', () => {
  it('matches broker suffixes and metal/index aliases cleanly', () => {
    expect(normalizeSymbolCore('XAUUSDm')).toBe('XAUUSD');
    expect(symbolMatchesChart('XAUUSDm', 'XAUUSD')).toBe(true);
    expect(symbolMatchesChart('GOLD', 'XAUUSD')).toBe(true);
    expect(symbolMatchesChart('USTECm', 'NAS100')).toBe(true);
    expect(symbolMatchesChart('EURUSD.raw', 'EURUSD')).toBe(true);
    expect(symbolMatchesChart('GBPUSD', 'XAUUSD')).toBe(false);
  });
});

describe('calcRiskPosition', () => {
  const goldSpec = {
    digits: 2,
    point: 0.01,
    tick_size: 0.01,
    tick_value: 1.0, // $1 per 0.01 move on 1.00 lot ($100 per $1 move)
    volume_min: 0.01,
    volume_max: 50,
    volume_step: 0.01,
  };

  it('sizes lots accurately from % equity risk and snaps down to broker step', () => {
    // Equity $10,000, 1% risk = $100. Entry 2650, SL 2645 ($5 move = $500/lot) -> 0.20 lots exact
    const r = calcRiskPosition({
      equity: 10000,
      riskMode: 'pct',
      riskValue: 1,
      side: 'buy',
      entryPrice: 2650,
      slPrice: 2645,
      tpPrice: 2665,
      spec: goldSpec,
    });
    expect(r.lots).toBe(0.2);
    expect(r.riskUsd).toBe(100);
    expect(r.riskPct).toBe(1);
    expect(r.rewardUsd).toBe(300);
    expect(r.rr).toBe(3);
    expect(r.warning).toBe('');
  });

  it('warns when SL is on the wrong side of entry', () => {
    const r = calcRiskPosition({
      equity: 5000,
      riskMode: 'usd',
      riskValue: 50,
      side: 'sell',
      entryPrice: 2650,
      slPrice: 2640, // wrong side for sell
      spec: goldSpec,
    });
    expect(r.lots).toBe(0);
    expect(r.warning).toContain('above entry');
  });

  it('computes fixed lot risk and snaps down safely', () => {
    expect(snapVolumeDown(0.159, { volume_step: 0.01 })).toBe(0.15);
    const r = calcRiskPosition({
      equity: 2000,
      riskMode: 'lots',
      fixedLots: 0.05,
      side: 'sell',
      entryPrice: 2650,
      slPrice: 2654,
      tpPrice: 2642,
      spec: goldSpec,
    });
    expect(r.lots).toBe(0.05);
    expect(r.riskUsd).toBe(20);
    expect(r.riskPct).toBe(1);
    expect(r.rr).toBe(2);
  });
});

describe('findNewsGuard', () => {
  it('flags active (±15m) and upcoming (<=30m) matching-currency high-impact news', () => {
    const now = Date.parse('2026-12-16T13:20:00Z');
    const brief = {
      news_blackouts: [
        { currency: 'USD', title: 'CPI m/m', starts_at: '2026-12-16T13:30:00Z', blackout_window: '20:15–20:45' },
      ],
    };
    expect(findNewsGuard(brief, 'XAUUSD', now)).toMatchObject({ level: 'active', currency: 'USD', title: 'CPI m/m' });
    expect(findNewsGuard(brief, 'EURGBP', now)).toBeNull();
  });
});
