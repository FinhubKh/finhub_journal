import { describe, expect, it } from 'vitest';
import {
  computeDrawdown,
  computeRiskAmount,
  computeStats,
  computeStreaks,
  computeTradePreview,
  getActiveTierForStep,
  getCurrentBalance,
  rebuildTradeChain,
  resolveActualPL,
  roundLots,
  roundMoney,
} from './calculations.js';

/** A plain plan: 10% per win, 5% per loss, 10-pip stop at $10 a pip. */
const CFG = {
  startingBalance: 100,
  targetBalance: 200,
  targetProfitPercent: 10,
  riskPercent: 5,
  riskRewardRatio: 2,
  stopLossPips: 10,
  lotSizeMethod: 'fixed_risk_pips',
  pipValuePerLot: 10,
  pointValuePerLot: 1,
};

/** 60% per win: the built-in "spreadsheet" tiers apply (10 → 40 loss cushion, 1:6). */
const TIERED = { ...CFG, targetProfitPercent: 60, riskPercent: 10, targetBalance: 1000 };

const trade = (id, result, extra = {}) => ({ id, result, date: '2026-11-02', ...extra });

describe('rounding', () => {
  it('rounds money and lots to cents', () => {
    expect(roundMoney(2.344)).toBe(2.34);
    expect(roundMoney(-1.236)).toBe(-1.24);
    expect(roundLots(0.126)).toBe(0.13);
    expect(computeRiskAmount(250, CFG)).toBe(12.5);
  });
});

describe('getActiveTierForStep', () => {
  it('uses explicit tiers, clamping steps outside them', () => {
    const cfg = { ...CFG, riskTiers: [{ from: 5, to: 8, lossCushion: 20, rr: 3 }, { from: 1, to: 4, lossCushion: 10, rr: 2 }] };
    expect(getActiveTierForStep(2, cfg)).toMatchObject({ lossCushion: 10 });
    expect(getActiveTierForStep(6, cfg)).toMatchObject({ lossCushion: 20 });
    expect(getActiveTierForStep(40, cfg)).toMatchObject({ lossCushion: 20 });
    expect(getActiveTierForStep(0, cfg)).toMatchObject({ lossCushion: 10 });
  });

  it('falls back to the spreadsheet tiers for a 60% plan', () => {
    expect(getActiveTierForStep(1, TIERED)).toEqual({ lossCushion: 10, rr: 6 });
    expect(getActiveTierForStep(5, TIERED)).toEqual({ lossCushion: 20, rr: 6 });
    expect(getActiveTierForStep(12, TIERED)).toEqual({ lossCushion: 30, rr: 6 });
    expect(getActiveTierForStep(99, TIERED)).toEqual({ lossCushion: 40, rr: 6 });
    expect(getActiveTierForStep(1, { ...CFG, targetBalance: 11873.02 })).toEqual({ lossCushion: 10, rr: 6 });
  });

  it('has no tier for a plain plan', () => {
    expect(getActiveTierForStep(1, CFG)).toBeNull();
    expect(getActiveTierForStep(1, null)).toBeNull();
  });
});

describe('computeTradePreview', () => {
  it('uses the plan percentages and the pip stop for the lot', () => {
    expect(computeTradePreview(100, CFG)).toEqual({
      riskAmount: 5,
      targetProfit: 10,
      suggestedLotSize: 0.05,
      riskPercent: 5,
      targetProfitPercent: 10,
    });
  });

  it('estimates the lot from the balance without a stop', () => {
    expect(computeTradePreview(1000, { ...CFG, stopLossPips: 0 }).suggestedLotSize).toBe(0.5);
  });

  it('follows the tier of the step', () => {
    expect(computeTradePreview(100, TIERED, 1)).toMatchObject({ riskAmount: 10, targetProfit: 60 });
    expect(computeTradePreview(100, TIERED, 5)).toMatchObject({ riskAmount: 5, targetProfit: 30 });
  });
});

describe('resolveActualPL', () => {
  it('uses a manual PL, else the preview for the result', () => {
    expect(resolveActualPL(100, CFG, 'win', 7.333)).toBe(7.33);
    expect(resolveActualPL(100, CFG, 'win')).toBe(10);
    expect(resolveActualPL(100, CFG, 'loss')).toBe(-5);
    expect(resolveActualPL(100, CFG, 'breakeven')).toBe(0);
    expect(resolveActualPL(100, CFG, 'win', Number.NaN)).toBe(10);
  });
});

describe('rebuildTradeChain', () => {
  it('numbers the trades and chains the balances', () => {
    const chain = rebuildTradeChain(CFG, [trade('a', 'win'), trade('b', 'loss'), trade('c', 'breakeven')]);
    expect(chain.map((t) => [t.tradeNumber, t.balanceBefore, t.actualPL, t.balanceAfter])).toEqual([
      [1, 100, 10, 110],
      [2, 110, -5.5, 104.5],
      [3, 104.5, 0, 104.5],
    ]);
    expect(chain[1]).toMatchObject({ id: 'b', riskAmount: 5.5, targetProfit: 11, suggestedLotSize: 0.06 });
  });

  it('keeps a manual PL only when the trade says so', () => {
    const chain = rebuildTradeChain(CFG, [
      trade('a', 'win', { useManualPL: true, actualPL: 3 }),
      trade('b', 'win', { useManualPL: false, actualPL: 99 }),
    ]);
    expect(chain.map((t) => t.actualPL)).toEqual([3, 10.3]);
  });

  it('uses the tier of each step', () => {
    const chain = rebuildTradeChain(TIERED, ['a', 'b', 'c', 'd', 'e'].map((id) => trade(id, 'loss')));
    expect(chain[0].riskAmount).toBe(10);
    expect(chain[4].riskAmount).toBe(roundMoney(chain[4].balanceBefore * 0.05));
  });
});

describe('getCurrentBalance', () => {
  it('is the last balance, or the start', () => {
    expect(getCurrentBalance(CFG, [])).toBe(100);
    expect(getCurrentBalance(CFG, rebuildTradeChain(CFG, [trade('a', 'win')]))).toBe(110);
  });
});

describe('computeStreaks', () => {
  it('tracks the current and best streaks; breakeven resets', () => {
    const r = (...results) => results.map((result, i) => trade(String(i), result));
    expect(computeStreaks(r('win', 'win', 'loss'))).toEqual({ currentStreak: 1, currentStreakType: 'loss', bestWinStreak: 2 });
    expect(computeStreaks(r('loss', 'win', 'win', 'win'))).toEqual({ currentStreak: 3, currentStreakType: 'win', bestWinStreak: 3 });
    expect(computeStreaks(r('win', 'breakeven'))).toEqual({ currentStreak: 0, currentStreakType: 'none', bestWinStreak: 1 });
    expect(computeStreaks([])).toEqual({ currentStreak: 0, currentStreakType: 'none', bestWinStreak: 0 });
  });
});

describe('computeDrawdown', () => {
  it('measures the deepest fall from a peak', () => {
    const chain = rebuildTradeChain(CFG, [trade('a', 'win'), trade('b', 'loss'), trade('c', 'loss')]);
    // 110 → 104.5 → 99.27 (peak 110)
    expect(computeDrawdown(chain, 100)).toEqual({ largestDrawdown: 10.73, largestDrawdownPercent: 9.75 });
    expect(computeDrawdown([], 100)).toEqual({ largestDrawdown: 0, largestDrawdownPercent: 0 });
  });
});

describe('computeStats', () => {
  it('summarises a chain', () => {
    const chain = rebuildTradeChain(CFG, [trade('a', 'win'), trade('b', 'loss'), trade('c', 'breakeven')]);
    expect(computeStats(CFG, chain)).toEqual({
      currentBalance: 104.5,
      targetBalance: 200,
      remainingAmount: 95.5,
      totalProfit: 10,
      totalLoss: 5.5,
      netProfit: 4.5,
      totalTrades: 3,
      winningTrades: 1,
      losingTrades: 1,
      breakevenTrades: 1,
      winRate: 33.33,
      currentStreak: 0,
      currentStreakType: 'none',
      bestWinStreak: 1,
      largestDrawdown: 5.5,
      largestDrawdownPercent: 5,
      progressPercent: 4.5,
      averageWin: 10,
      averageLoss: 5.5,
      profitFactor: 1.82,
      expectedValue: -0.33,
    });
  });

  it('handles no trades, no losses and a target below the start', () => {
    expect(computeStats(CFG, [])).toMatchObject({ winRate: 0, profitFactor: 0, expectedValue: 0, progressPercent: 0 });
    const wins = rebuildTradeChain(CFG, [trade('a', 'win')]);
    expect(computeStats(CFG, wins).profitFactor).toBe(Infinity);
    expect(computeStats({ ...CFG, targetBalance: 50 }, wins)).toMatchObject({ progressPercent: 0, remainingAmount: 0 });
  });
});
