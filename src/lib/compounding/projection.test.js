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

describe('tradesNeededToTarget', () => {
  it('counts all-win steps from a balance', () => {
    // 100 → 110 → 121 → 133.1 → 146.41 → 161.05
    expect(tradesNeededToTarget(CFG)).toBe(5);
    expect(tradesNeededToTarget(CFG, 121)).toBe(3);
    expect(tradesNeededToTarget(CFG, 150)).toBe(0);
  });

  it('stops at 500', () => {
    expect(tradesNeededToTarget({ ...CFG, targetProfitPercent: 0.001, targetBalance: 1e9 })).toBe(500);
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
