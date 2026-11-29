import { tradesNeededToTarget } from './projection';

/** `tradesLogged` places "from now" on the plan's steps, so the next trade uses its own risk tier. */
export function getTradesToGoalSummary(config, currentBalance, tradesLogged = 0) {
  const atGoal = currentBalance >= config.targetBalance;
  const winsFromStart = tradesNeededToTarget(config, config.startingBalance);
  const winsRemaining = atGoal ? 0 : tradesNeededToTarget(config, currentBalance, tradesLogged + 1);

  return {
    atGoal,
    winsFromStart,
    winsRemaining,
    totalWinsIfAllWinFromStart: winsFromStart,
  };
}
