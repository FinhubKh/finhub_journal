import { describe, expect, it } from 'vitest';
import {
  calcRiskPosition,
  defaultBracketPrices,
  estimateLevelPnl,
  evaluateDeskRiskGuard,
  findNewsGuard,
  inferPositionValuePerUnit,
  lossStreakFromBrief,
  normalizeSymbolCore,
  snapPriceToSpec,
  snapVolumeDown,
  symbolMatchesChart,
  validateLiveStopLevel,
} from './terminalRisk';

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

describe('lossStreakFromBrief', () => {
  it('reads current_streak from the pre-session brief', () => {
    expect(lossStreakFromBrief({ current_streak: { type: 'loss', count: 3 } })).toBe(3);
    expect(lossStreakFromBrief({ current_streak: { type: 'win', count: 4 } })).toBe(0);
    expect(lossStreakFromBrief({ streak: { kind: 'loss', count: 2 } })).toBe(2);
    expect(lossStreakFromBrief(null)).toBe(0);
  });
});

describe('evaluateDeskRiskGuard', () => {
  it('lets an order through when every rule is off', () => {
    expect(evaluateDeskRiskGuard({ lots: 2, todayPnl: -500, lossStreak: 4 })).toBe('');
  });

  it('blocks size, daily loss, and a loss streak once those limits are on', () => {
    const rules = { maxLot: 0.5, dailyLossUsd: 100, stopAfterLosses: 2 };
    expect(evaluateDeskRiskGuard({ lots: 0.6, todayPnl: 0, lossStreak: 0, rules })).toBe('Max lot is 0.5');
    expect(evaluateDeskRiskGuard({ lots: 0.1, todayPnl: -100, lossStreak: 0, rules })).toBe('Daily loss limit hit (−$100)');
    expect(evaluateDeskRiskGuard({ lots: 0.1, todayPnl: 20, lossStreak: 2, rules })).toBe('Stopped after 2 losses in a row');
    expect(evaluateDeskRiskGuard({ lots: 0.5, todayPnl: -99, lossStreak: 1, rules })).toBe('');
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

describe('on-chart SL/TP helpers', () => {
  const goldSpec = { digits: 2, point: 0.01, tick_size: 0.01, tick_value: 1.0 };

  it('snaps raw chart prices to broker tick precision', () => {
    expect(snapPriceToSpec(2645.127, goldSpec)).toMatchObject({ value: 2645.13, text: '2645.13', digits: 2 });
    expect(snapPriceToSpec(1.084264, { digits: 5, point: 0.00001 })).toMatchObject({ value: 1.08426, text: '1.08426', digits: 5 });
  });

  it('estimates signed P&L at a price level and infers value per unit from live position', () => {
    expect(estimateLevelPnl({ side: 'buy', entryPrice: 2650, targetPrice: 2645, lots: 0.1, spec: goldSpec })).toBe(-50);
    expect(estimateLevelPnl({ side: 'buy', entryPrice: 2650, targetPrice: 2662, lots: 0.1, spec: goldSpec })).toBe(120);
    expect(estimateLevelPnl({ side: 'sell', entryPrice: 2650, targetPrice: 2640, lots: 0.1, spec: goldSpec })).toBe(100);

    const vpu = inferPositionValuePerUnit({ side: 'buy', volume: 0.05, price_open: 2650, price_current: 2652, profit: 10 }, null);
    expect(vpu).toBeCloseTo(5, 4);
    expect(estimateLevelPnl({ side: 'buy', entryPrice: 2650, targetPrice: 2660, valuePerUnit: vpu })).toBe(50);
  });

  it('builds visible 1:2 R:R default brackets for buy and sell', () => {
    const buy = defaultBracketPrices({ side: 'buy', entryPrice: 2650, spec: goldSpec, visibleSpan: 100 });
    expect(buy.sl).toBeLessThan(2650);
    expect(buy.tp).toBeGreaterThan(2650);
    expect(Math.round((buy.tp - 2650) / (2650 - buy.sl))).toBe(2);

    const sell = defaultBracketPrices({ side: 'sell', entryPrice: 2650, spec: goldSpec, visibleSpan: 100 });
    expect(sell.sl).toBeGreaterThan(2650);
    expect(sell.tp).toBeLessThan(2650);

    // Entry near the top of the viewport must clamp TP inside the visible chart instead of spawning off-screen
    const clamped = defaultBracketPrices({ side: 'buy', entryPrice: 2685, spec: goldSpec, topPrice: 2700, bottomPrice: 2600 });
    expect(clamped.tp).toBeLessThanOrEqual(2690);
    expect(clamped.tp).toBeGreaterThan(2685);
  });

  it('validates live MT5 SL/TP against current price while permitting trailing stops in profit', () => {
    // Buy entered at 2640, now at 2660: dragging SL to 2650 (in profit!) must be allowed
    expect(validateLiveStopLevel({ side: 'buy', kind: 'sl', targetPrice: 2650, currentPrice: 2660, digits: 2 }).ok).toBe(true);
    expect(validateLiveStopLevel({ side: 'buy', kind: 'sl', targetPrice: 2665, currentPrice: 2660, digits: 2 }).ok).toBe(false);
    expect(validateLiveStopLevel({ side: 'buy', kind: 'tp', targetPrice: 2670, currentPrice: 2660, digits: 2 }).ok).toBe(true);
    expect(validateLiveStopLevel({ side: 'sell', kind: 'sl', targetPrice: 2655, currentPrice: 2640, digits: 2 }).ok).toBe(true);
    expect(validateLiveStopLevel({ side: 'sell', kind: 'tp', targetPrice: 2620, currentPrice: 2640, digits: 2 }).ok).toBe(true);
    expect(validateLiveStopLevel({ side: 'sell', kind: 'tp', targetPrice: 2645, currentPrice: 2640, digits: 2 }).ok).toBe(false);
  });
});
