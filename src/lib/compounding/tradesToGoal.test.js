import { describe, expect, it } from 'vitest';
import { getTradesToGoalSummary } from './tradesToGoal.js';

const CFG = { startingBalance: 100, targetBalance: 150, targetProfitPercent: 10, riskPercent: 5, stopLossPips: 10, pipValuePerLot: 10 };

describe('getTradesToGoalSummary', () => {
  it('counts wins from now and from the start', () => {
    expect(getTradesToGoalSummary(CFG, 121)).toEqual({
      atGoal: false,
      winsFromStart: 5,
      winsRemaining: 3,
      totalWinsIfAllWinFromStart: 5,
    });
  });

  it('reports the goal once the balance reaches the target', () => {
    expect(getTradesToGoalSummary(CFG, 150)).toMatchObject({ atGoal: true, winsRemaining: 0, winsFromStart: 5 });
  });
});
