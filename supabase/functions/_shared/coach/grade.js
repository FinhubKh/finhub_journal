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
  const criteria = [];
  let score = 0;
  const hasBaseline = Boolean(baseline && Number(baseline.trade_count) > 0);

  const exp = Number(period?.expectancy) || 0;
  const baseExp = Number(baseline?.expectancy) || 0;
  let expPts = 0;
  let expSummary = '';
  if (exp > 0 && (!hasBaseline || exp >= baseExp)) {
    expPts = 2;
    expSummary = hasBaseline
      ? `expectancy ${money(exp)} per trade, at or above the 30-day ${money(baseExp)} (+2)`
      : `positive expectancy ${money(exp)} per trade (+2)`;
  } else if (exp > 0) {
    expPts = 1;
    expSummary = `expectancy ${money(exp)} per trade is positive but below the 30-day ${money(baseExp)} (+1)`;
  } else {
    expSummary = `expectancy ${money(exp)} per trade is not positive (+0)`;
  }
  score += expPts;
  reasons.push(expSummary);
  criteria.push({ id: 'expectancy', passed: expPts === 2, partial: expPts === 1, points: expPts, max_points: 2, summary: expSummary });

  const streak = Number(period?.streaks?.worst_loss_streak) || 0;
  let streakPts = 0;
  let streakSummary = '';
  if (streak < LOSS_STREAK_LIMIT) {
    streakPts = 1;
    streakSummary = `longest losing streak ${streak}, under ${LOSS_STREAK_LIMIT} (+1)`;
  } else {
    streakSummary = `${streak} losses in a row (+0)`;
  }
  score += streakPts;
  reasons.push(streakSummary);
  criteria.push({ id: 'streak', passed: streakPts === 1, points: streakPts, max_points: 1, summary: streakSummary });

  const worstPnl = Number(period?.worst_trade?.pnl_usd) || 0;
  const biggestLoss = worstPnl < 0 ? -worstPnl : 0;
  const avgLoss = Number(baseline?.avg_loss) || 0;
  const limit = OVERSIZED_LOSS_MULTIPLE * avgLoss;
  let riskPts = 0;
  let riskSummary = '';
  if (hasBaseline && avgLoss > 0 && biggestLoss > limit) {
    riskSummary = `biggest loss ${money(biggestLoss)} is over ${OVERSIZED_LOSS_MULTIPLE}x the 30-day average loss ${money(avgLoss)} (+0)`;
  } else {
    riskPts = 1;
    riskSummary = hasBaseline && avgLoss > 0
      ? `biggest loss ${money(biggestLoss)} within ${OVERSIZED_LOSS_MULTIPLE}x the 30-day average loss ${money(avgLoss)} (+1)`
      : 'no baseline average loss to compare against (+1)';
  }
  score += riskPts;
  reasons.push(riskSummary);
  criteria.push({ id: 'risk', passed: riskPts === 1, points: riskPts, max_points: 1, summary: riskSummary });

  const grade = score >= 4 ? 'A' : score === 3 ? 'B' : score === 2 ? 'C' : 'D';
  return { grade, score, reasons, criteria };
}
