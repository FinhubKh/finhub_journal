import { fmtBalance, fmtPnlStrict, normalizePnlDenomination } from './format.js';

/** Header label for the active PnL denomination. */
export function overviewDenominationLabel(denomination) {
  return normalizePnlDenomination(denomination) === 'cent' ? 'Cent' : 'USD';
}

function payoffRatio(avgWin, avgLoss) {
  const win = Math.abs(Number(avgWin) || 0);
  const loss = Math.abs(Number(avgLoss) || 0);
  if (win > 0 && loss > 0) return win / loss;
  return null;
}

/**
 * One-line health read for Overview. Null when there are no closed trades.
 */
export function overviewEdgeLine({
  trades = 0,
  wr = 0,
  totalPnl = 0,
  avgWin = 0,
  avgLoss = 0,
  expectancy = 0,
  denomination = 'usd',
} = {}) {
  if (!(Number(trades) > 0)) return null;

  const wrText = Math.round(Number(wr) || 0);
  const pnl = Number(totalPnl) || 0;
  const payoff = payoffRatio(avgWin, avgLoss);
  const payoffText = payoff != null ? `${payoff.toFixed(2)}×` : null;
  const expectancyText = fmtPnlStrict(expectancy, denomination, { group: true });

  if (pnl > 0) {
    if (payoff != null && payoff >= 1) {
      if (wrText < 50) {
        return `Profitable with a ${wrText}% win rate because winners are ${payoffText} losers.`;
      }
      return `Profitable with a ${wrText}% win rate. Winners are ${payoffText} losers.`;
    }
    return `Profitable. Expectancy ${expectancyText} per trade.`;
  }

  if (pnl < 0) {
    const down = fmtBalance(Math.abs(pnl), denomination, { group: true });
    if (payoffText) {
      return `Down ${down} with a ${wrText}% win rate. Winners are ${payoffText} losers.`;
    }
    return `Down ${down}. Expectancy ${expectancyText} per trade.`;
  }

  return `Flat with a ${wrText}% win rate.`;
}

/** Prefix a risk hint when Overview is showing combined Portfolio figures. */
export function portfolioRiskHint(hint, portfolioScope) {
  if (hint == null || hint === '') return undefined;
  return portfolioScope ? `Worst account · ${hint}` : hint;
}
