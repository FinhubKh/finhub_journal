/**
 * Debrief grade from stats & behavioral leaks (never from the LLM), so it is consistent day to day.
 * Points (max 4): expectancy 0–2, discipline 0–1 (streak + tilt leaks), risk 0–1 (R-aware + 2x avg loss).
 * 4 = A, 3 = B, 2 = C, 0–1 = D.
 */

export const LOSS_STREAK_LIMIT = 3;
export const OVERSIZED_LOSS_MULTIPLE = 2;
export const MAX_LOSS_R_LIMIT = 2.0;

/** $5.00 and -$5.00 (not $-5.00); a value that rounds to zero prints $0.00. */
function money(n) {
  const v = Math.round(Number(n) * 100) / 100;
  return `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`;
}

export function computeGrade({ period, baseline, leaks = null }) {
  const reasons = [];
  const criteria = [];
  let score = 0;
  const hasBaseline = Boolean(baseline && Number(baseline.trade_count) > 0);

  // 1) Expectancy (0–2 pts)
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

  // 2) Discipline (0–1 pt): losing streak < 3 AND no negative-PnL revenge/lot-spike tilt leaks
  const streak = Number(period?.streaks?.worst_loss_streak) || 0;
  const revengeLeak = leaks?.revenge_trades && Number(leaks.revenge_trades.pnl) < 0 ? leaks.revenge_trades : null;
  const spikeLeak = leaks?.lot_spikes && Number(leaks.lot_spikes.pnl) < 0 ? leaks.lot_spikes : null;
  let streakPts = 0;
  let streakSummary = '';
  if (streak >= LOSS_STREAK_LIMIT) {
    streakSummary = `${streak} losses in a row (+0)`;
  } else if (revengeLeak) {
    streakSummary = `revenge re-entries (${revengeLeak.count} trades, ${money(revengeLeak.pnl)}) broke discipline (+0)`;
  } else if (spikeLeak) {
    streakSummary = `post-loss size spike up to ${spikeLeak.max_multiple}x (${money(spikeLeak.pnl)}) broke discipline (+0)`;
  } else {
    streakPts = 1;
    streakSummary = `longest losing streak ${streak}, under ${LOSS_STREAK_LIMIT} (+1)`;
  }
  score += streakPts;
  reasons.push(streakSummary);
  criteria.push({ id: 'streak', passed: streakPts === 1, points: streakPts, max_points: 1, summary: streakSummary });

  // 3) Risk (0–1 pt): R-multiple aware so account-size scaling doesn't penalize disciplined risk
  const worstPnl = Number(period?.worst_trade?.pnl_usd) || 0;
  const biggestLoss = worstPnl < 0 ? -worstPnl : 0;
  const worstRRaw = Number(period?.worst_trade?.r_value);
  const hasTrackedR = Number.isFinite(worstRRaw) && worstRRaw < 0;
  const avgLoss = Number(baseline?.avg_loss) || 0;
  const limit = OVERSIZED_LOSS_MULTIPLE * avgLoss;
  let riskPts = 0;
  let riskSummary = '';

  if (hasTrackedR && Math.abs(worstRRaw) > MAX_LOSS_R_LIMIT) {
    riskSummary = `biggest loss ${worstRRaw.toFixed(2)}R (${money(biggestLoss)}) exceeded -${MAX_LOSS_R_LIMIT.toFixed(1)}R risk cap (+0)`;
  } else if (hasTrackedR && Math.abs(worstRRaw) <= 1.5) {
    riskPts = 1;
    riskSummary = `biggest loss ${worstRRaw.toFixed(2)}R (${money(biggestLoss)}) stayed within normal R risk (+1)`;
  } else if (hasBaseline && avgLoss > 0 && biggestLoss > limit) {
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
