import { computeTradePreview, getCurrentBalance, roundMoney } from './calculations';

// The third argument (a row count) is unused: the sheet shows the plan horizon, capped at 500 rows.
export function buildSpreadsheetRows(config, trades, _projectionCount = 15) {
  const rows = [];

  for (const trade of trades) {
    const preview = computeTradePreview(trade.balanceBefore, config, trade.tradeNumber);
    rows.push({
      tradeNumber: trade.tradeNumber,
      balanceBefore: trade.balanceBefore,
      profitNeeded: trade.targetProfit,
      riskAmount: preview.riskAmount,
      balanceAfterWin: roundMoney(trade.balanceBefore + preview.targetProfit),
      balanceAfterLoss: roundMoney(trade.balanceBefore - preview.riskAmount),
      balanceAfterActual: trade.balanceAfter,
      lotSize: trade.suggestedLotSize,
      status: 'completed',
      result: trade.result,
      tradeId: trade.id,
      date: trade.date,
      actualPL: trade.actualPL,
      calendarTrades: trade.calendarTrades,
      calendarWinTrades: trade.calendarWinTrades,
      calendarLossTrades: trade.calendarLossTrades,
      isProjection: false,
    });
  }

  let balance = getCurrentBalance(config, trades);
  const startNumber = trades.length + 1;
  let tradeNumber = startNumber;

  // Determine exact rows target dynamically:
  // 1. If config.timeHorizon is specified (e.g. 20, 52), show exactly that many trades.
  // 2. Otherwise, calculate tradesNeededToTarget (the exact trades needed to hit target balance).
  let targetHorizon;
  if (config.timeHorizon && Number(config.timeHorizon) > 0) {
    targetHorizon = Number(config.timeHorizon);
  } else {
    targetHorizon = tradesNeededToTarget(config, config.startingBalance);
  }

  const maxRows = Math.min(500, Math.max(startNumber, targetHorizon));

  while (tradeNumber <= maxRows) {
    const preview = computeTradePreview(balance, config, tradeNumber);
    const isCurrent = tradeNumber === startNumber;

    rows.push({
      tradeNumber,
      balanceBefore: balance,
      profitNeeded: preview.targetProfit,
      riskAmount: preview.riskAmount,
      balanceAfterWin: roundMoney(balance + preview.targetProfit),
      balanceAfterLoss: roundMoney(balance - preview.riskAmount),
      lotSize: preview.suggestedLotSize,
      status: isCurrent ? 'current' : 'pending',
      isProjection: true,
    });

    balance = roundMoney(balance + preview.targetProfit);
    tradeNumber += 1;
  }

  return rows;
}

/**
 * Wins in a row needed to reach the target from `fromBalance` (default: the starting balance),
 * the first of them being step `startStep` (default 1; trades logged + 1 for "from now"). Each
 * step uses its own risk tier, as buildSpreadsheetRows and computeTradePreview do. At most 500.
 */
export function tradesNeededToTarget(config, fromBalance, startStep = 1) {
  let balance = fromBalance ?? config.startingBalance;
  let count = 0;
  const max = 500;
  while (balance < config.targetBalance && count < max) {
    const preview = computeTradePreview(balance, config, startStep + count);
    balance = roundMoney(balance + preview.targetProfit);
    count += 1;
  }
  return count;
}
