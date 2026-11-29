import { describe, expect, it } from 'vitest';
import { rebuildTradeChain } from './calculations.js';
import { buildSpreadsheetRows, tradesNeededToTarget } from './projection.js';

const CFG = {
  startingBalance: 100,
  targetBalance: 150,
  targetProfitPercent: 10,
  riskPercent: 5,
  riskRewardRatio: 2,
  stopLossPips: 10,
  lotSizeMethod: 'fixed_risk_pips',
  pipValuePerLot: 10,
  pointValuePerLot: 1,
};

/** 60% per win: the built-in spreadsheet tiers apply (steps 1-4 win 60%, 5-8 win 30%, ...). */
const TIERED = { ...CFG, targetProfitPercent: 60, riskPercent: 10, targetBalance: 1000 };

describe('tradesNeededToTarget', () => {
  it('counts all-win steps from a balance', () => {
    // 100 → 110 → 121 → 133.1 → 146.41 → 161.05
    expect(tradesNeededToTarget(CFG)).toBe(5);
    expect(tradesNeededToTarget(CFG, 121)).toBe(3);
    expect(tradesNeededToTarget(CFG, 150)).toBe(0);
  });

  it('stops at 500', () => {
    expect(tradesNeededToTarget({ ...CFG, targetProfitPercent: 0.001, targetBalance: 1e9 })).toBe(500);
    expect(tradesNeededToTarget({ ...TIERED, targetBalance: 1e300 })).toBe(500);
  });

  it('walks the risk tier of each step', () => {
    // Steps 1-4 win 60%, steps 5-8 win 30% (the built-in spreadsheet tiers):
    // 100 → 160 → 256 → 409.6 → 655.36 → 851.97 → 1107.56. A flat 60% would say 5.
    expect(tradesNeededToTarget(TIERED)).toBe(6);
    // From step 5 the tier is already 30%: 655.36 → 851.97 → 1107.56.
    expect(tradesNeededToTarget(TIERED, 655.36, 5)).toBe(2);
    // From step 1 the same balance gets the 60% tier: 655.36 → 1048.58.
    expect(tradesNeededToTarget(TIERED, 655.36)).toBe(1);
  });

  it('uses explicit risk tiers', () => {
    // 1:2 at a 10% cushion (20% per win) for steps 1-2, then 1:1 at 10% (10% per win).
    const cfg = { ...CFG, targetBalance: 200, riskTiers: [{ from: 1, to: 2, lossCushion: 10, rr: 2 }, { from: 3, to: 99, lossCushion: 10, rr: 1 }] };
    // 100 → 120 → 144 → 158.4 → 174.24 → 191.66 → 210.83
    expect(tradesNeededToTarget(cfg)).toBe(6);
  });
});

describe('tiered sheet horizon', () => {
  it('projects until the tiered all-win path reaches the target', () => {
    const rows = buildSpreadsheetRows(TIERED, [], 500);
    expect(rows).toHaveLength(6);
    expect(rows.at(-1).balanceAfterWin).toBeGreaterThanOrEqual(TIERED.targetBalance);
    expect(rows.at(-2).balanceAfterWin).toBeLessThan(TIERED.targetBalance);
  });
});

describe('buildSpreadsheetRows', () => {
  it('projects from the start when nothing is logged', () => {
    const rows = buildSpreadsheetRows(CFG, [], 500);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      tradeNumber: 1,
      balanceBefore: 100,
      profitNeeded: 10,
      riskAmount: 5,
      balanceAfterWin: 110,
      balanceAfterLoss: 95,
      lotSize: 0.05,
      status: 'current',
      isProjection: true,
    });
    expect(rows.slice(1).every((r) => r.status === 'pending')).toBe(true);
    expect(rows[1].balanceBefore).toBe(110);
  });

  it('lists the logged trades first, then the projection from the current balance', () => {
    const trades = rebuildTradeChain(CFG, [
      { id: 't1', result: 'win', date: '2026-11-02' },
      { id: 't2', result: 'loss', date: '2026-11-03' },
    ]);
    const rows = buildSpreadsheetRows(CFG, trades, 500);
    expect(rows[0]).toMatchObject({ tradeNumber: 1, status: 'completed', tradeId: 't1', date: '2026-11-02', balanceAfterActual: 110, isProjection: false });
    expect(rows[1]).toMatchObject({ tradeNumber: 2, status: 'completed', result: 'loss', balanceAfterActual: 104.5, balanceAfterWin: 121 });
    expect(rows[2]).toMatchObject({ tradeNumber: 3, status: 'current', balanceBefore: 104.5 });
    expect(rows[rows.length - 1].tradeNumber).toBe(5);
  });

  it('shows the plan horizon when it has one, and always the next row', () => {
    expect(buildSpreadsheetRows({ ...CFG, timeHorizon: 8 }, [], 500)).toHaveLength(8);
    const trades = rebuildTradeChain(CFG, Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, result: 'win' })));
    const rows = buildSpreadsheetRows(CFG, trades, 500);
    expect(rows).toHaveLength(7);
    expect(rows[6].status).toBe('current');
  });
});
