import { startingEquityFromStats } from './equityChart.js';

/** Display string for a profit factor; '—' when it is not meaningful. */
export function formatProfitFactor(pf) {
  if (pf === '∞') return '∞';
  const n = Number(pf);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toFixed(2);
}

/** Annualised Sharpe ratio from daily PnL rows; null with < 2 days or zero variance. */
export function dailySharpe(daily) {
  if (!Array.isArray(daily) || daily.length < 2) return null;
  const pnls = daily.map((d) => Number(d.pnl) || 0);
  const mean = pnls.reduce((a, b) => a + b, 0) / pnls.length;
  const variance = pnls.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (pnls.length - 1);
  const sd = Math.sqrt(variance);
  return sd > 0 ? Number(((mean / sd) * Math.sqrt(252)).toFixed(2)) : null;
}

/**
 * Every number the Overview shows, derived from journal stats.
 * Shared by classic OverviewPage and the v2 Overview so both always agree.
 */
export function computeOverviewMetrics({
  stats,
  daily,
  isAccountView = false,
  startingBalance = 0,
  tradeExtremes = null,
}) {
  const totalPnl = Number(stats?.totalPnl) || 0;
  const deposits = Number(stats?.deposits) || 0;
  const withdrawals = Number(stats?.withdrawals) || 0;
  // Capital base for DD% / risk: money put in, never negative net cashflow.
  const capitalBase = (isAccountView ? Number(startingBalance) || 0 : 0)
    || deposits
    || startingEquityFromStats(stats);
  const currentBalance = stats?.balance != null ? Number(stats.balance) : capitalBase + totalPnl;
  const trades = Number(stats?.total) || 0;
  const wins = Number(stats?.wins) || 0;
  const losses = Number(stats?.losses) || 0;
  const pf = stats?.pf;
  const pfInfinite = pf === '∞';
  const pfNum = parseFloat(pf);
  const maxDd = Number(stats?.maxDD) || 0;

  return {
    totalPnl,
    deposits,
    withdrawals,
    capitalBase,
    currentBalance,
    trades,
    wins,
    losses,
    beCount: Math.max(0, trades - wins - losses),
    wr: Number(stats?.wr) || 0,
    pf,
    pfInfinite,
    pfPositive: pfInfinite || (!Number.isNaN(pfNum) && pfNum >= 1),
    expectancy: Number(stats?.expectancy) || 0,
    avgR: Number(stats?.avgR) || 0,
    maxDd,
    maxDdPercent: capitalBase > 0 && maxDd > 0 ? Number(((maxDd / capitalBase) * 100).toFixed(1)) : 0,
    recovery: totalPnl > 0 && maxDd > 0 ? Number((totalPnl / maxDd).toFixed(2)) : 0,
    sharpe: dailySharpe(daily),
    bestTrade: Number(tradeExtremes?.bestTrade) || 0,
    worstTrade: Number(tradeExtremes?.worstTrade) || 0,
    bestStreak: Number(stats?.bestStreak) || 0,
    worstStreak: Number(stats?.worstStreak) || 0,
    tradingDays: Array.isArray(daily) ? daily.length : 0,
  };
}
