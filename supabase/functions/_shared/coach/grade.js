/**
 * Debrief grade from stats, not from the model, so it is consistent day to day.
 * Points (max 4): expectancy 0–2, discipline 0–1, risk 0–1. 4 = A, 3 = B, 2 = C, 0–1 = D.
 * Thresholds are tuned during the beta; grade.test.js pins the current values.
 */

export const LOSS_STREAK_LIMIT = 3;
export const OVERSIZED_LOSS_MULTIPLE = 2;

/** $5.00 and -$5.00 (not $-5.00); a value that rounds to zero prints $0.00. */
function money(n) {
  const v = Math.round(Number(n) * 100) / 100;
  return `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`;
}

export function computeGrade({ period, baseline }) {
  const reasons = [];
  let score = 0;
  const hasBaseline = Boolean(baseline && Number(baseline.trade_count) > 0);

  const exp = Number(period?.expectancy) || 0;
  const baseExp = Number(baseline?.expectancy) || 0;
  if (exp > 0 && (!hasBaseline || exp >= baseExp)) {
    score += 2;
    reasons.push(hasBaseline
      ? `expectancy ${money(exp)} per trade, at or above the 30-day ${money(baseExp)} (+2)`
      : `positive expectancy ${money(exp)} per trade (+2)`);
  } else if (exp > 0) {
    score += 1;
    reasons.push(`expectancy ${money(exp)} per trade is positive but below the 30-day ${money(baseExp)} (+1)`);
  } else {
    reasons.push(`expectancy ${money(exp)} per trade is not positive (+0)`);
  }

  const streak = Number(period?.streaks?.worst_loss_streak) || 0;
  if (streak < LOSS_STREAK_LIMIT) {
    score += 1;
    reasons.push(`longest losing streak ${streak}, under ${LOSS_STREAK_LIMIT} (+1)`);
  } else {
    reasons.push(`${streak} losses in a row (+0)`);
  }

  const worstPnl = Number(period?.worst_trade?.pnl_usd) || 0;
  const biggestLoss = worstPnl < 0 ? -worstPnl : 0;
  const avgLoss = Number(baseline?.avg_loss) || 0;
  const limit = OVERSIZED_LOSS_MULTIPLE * avgLoss;
  if (hasBaseline && avgLoss > 0 && biggestLoss > limit) {
    reasons.push(`biggest loss ${money(biggestLoss)} is over ${OVERSIZED_LOSS_MULTIPLE}x the 30-day average loss ${money(avgLoss)} (+0)`);
  } else {
    score += 1;
    reasons.push(hasBaseline && avgLoss > 0
      ? `biggest loss ${money(biggestLoss)} within ${OVERSIZED_LOSS_MULTIPLE}x the 30-day average loss (+1)`
      : 'no baseline average loss to compare against (+1)');
  }

  const grade = score >= 4 ? 'A' : score === 3 ? 'B' : score === 2 ? 'C' : 'D';
  return { grade, score, reasons };
}
