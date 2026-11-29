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

  it('counts the wins left from the next step, in its risk tier', () => {
    const tiered = { ...CFG, targetProfitPercent: 60, riskPercent: 10, targetBalance: 1000 };
    // Four trades logged: the next is step 5, which wins 30% (not the 60% of step 1).
    expect(getTradesToGoalSummary(tiered, 655.36, 4)).toMatchObject({ atGoal: false, winsFromStart: 6, winsRemaining: 2 });
    expect(getTradesToGoalSummary(tiered, 655.36)).toMatchObject({ winsRemaining: 1 });
  });
});
