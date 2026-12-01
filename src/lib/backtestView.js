import { parseBacktestStoredPayload } from './mt5BacktestParse.js';

const EMPTY_BREAKDOWN = Object.freeze({ symbol: [], session: [] });

/** A backtest is denominated in cents or dollars, nothing else. */
export function backtestCurrency(row) {
  return row?.currency === 'cent' ? 'cent' : 'usd';
}

/** A strategy "has data" once a report with a date range and at least one trade was saved. */
export function backtestHasUpload(row) {
  return Boolean(row?.range_from && row?.range_to && (Number(row?.trade_count) || 0) > 0);
}

/** Newest first (by created_at). */
export function sortNewest(rows) {
  return [...(rows || [])].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

/** Highest net PnL first. */
export function sortByPnl(rows) {
  return [...(rows || [])].sort((a, b) => (Number(b.total_pnl) || 0) - (Number(a.total_pnl) || 0));
}

/** Display values for one strategy in the cards and the ranking table. */
export function backtestRowView(row) {
  const hasUpload = backtestHasUpload(row);
  const pnl = Number(row.total_pnl) || 0;
  const wins = Number(row.wins) || 0;
  const losses = Number(row.losses) || 0;
  const completed = wins + losses + (Number(row.be_count) || 0);
  const winRate = completed > 0 ? (wins / completed) * 100 : 0;
  const pfNum = row.profit_factor == null ? NaN : Number(row.profit_factor);
  const hasPf = Number.isFinite(pfNum);
  // Tone the rounded value so the colour always matches the text shown (1.499 reads "1.50").
  const pfShown = hasPf ? Number(pfNum.toFixed(2)) : NaN;
  let pfTone = 'neutral';
  if (hasPf) pfTone = pfShown >= 1.5 ? 'good' : pfShown >= 1 ? 'warn' : 'bad';

  const autoStatus = String(row.auto_status || '').trim();
  return {
    id: row.id,
    name: row.name,
    symbol: row.report_symbol || 'No symbol',
    range: hasUpload ? `${row.range_from} → ${row.range_to}` : '',
    hasUpload,
    autoStatus,
    autoError: row.auto_error || '',
    currency: backtestCurrency(row),
    pnl,
    pnlTone: pnl >= 0 ? 'good' : 'bad',
    trades: Number(row.trade_count) || 0,
    winRate: winRate.toFixed(1),
    winRateTone: winRate >= 50 ? 'good' : 'bad',
    record: `${wins}W / ${losses}L`,
    pf: hasPf ? pfNum.toFixed(2) : 'N/A',
    pfTone,
  };
}

/** Profit factor text: ∞ when there were wins and no losses, '—' when not meaningful. */
export function formatBacktestPf(value, infinite) {
  if (infinite) return '∞';
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toFixed(2);
}

/** The strategy row plus the breakdown / trades stored as JSON in source_html. */
export function backtestMeta(row) {
  if (!row) return null;
  const trades = Number(row.trade_count) || 0;
  const wins = Number(row.wins) || 0;
  const losses = Number(row.losses) || 0;
  const stored = parseBacktestStoredPayload(row.source_html);
  return {
    name: row.name,
    symbol: row.report_symbol,
    currency: backtestCurrency(row),
    rangeFrom: row.range_from,
    rangeTo: row.range_to,
    totalPnl: Number(row.total_pnl) || 0,
    tradeCount: trades,
    wins,
    losses,
    beCount: Number(row.be_count) || 0,
    wr: trades > 0 ? Math.round((wins / trades) * 100) : 0,
    profitFactor: row.profit_factor,
    profitFactorInfinite: row.profit_factor == null && trades > 0 && losses === 0 && wins > 0,
    breakdown: stored.breakdown || { symbol: [], session: [] },
    trades: stored.trades,
  };
}

/**
 * Deepest peak-to-trough drop of cumulative daily PnL, starting from 0.
 * `daily` is `dailyRowsForCalendar` rows (`{ date, pnl, … }`), not raw API rows.
 */
export function maxDrawdownFromDaily(daily) {
  let peak = 0;
  let cum = 0;
  let max = 0;
  for (const d of daily || []) {
    cum += Number(d.pnl) || 0;
    if (cum > peak) peak = cum;
    if (peak - cum > max) max = peak - cum;
  }
  return max;
}

/**
 * Every number the v2 backtest Overview shows, in the shape the v2 Overview cards read.
 * Prefers the values MT5 reported, with the same fallbacks as classic RiskCard / HighlightsCard.
 * `daily` is `dailyRowsForCalendar` rows (`{ date, pnl, … }`), not raw API rows.
 */
export function computeBacktestMetrics(meta, daily) {
  const b = meta?.breakdown || EMPTY_BREAKDOWN;
  const trades = meta?.tradeCount || 0;
  const totalPnl = meta?.totalPnl || 0;
  const initialDeposit = Number(b.initialDeposit) || 0;
  // `??` (not `||`): a reported drawdown of 0 is kept, only a missing one is recomputed.
  const maxDd = Number(b.maxDdAmount ?? maxDrawdownFromDaily(daily)) || 0;
  const pfText = formatBacktestPf(meta?.profitFactor, meta?.profitFactorInfinite);
  const sharpe = b.sharpeRatio == null ? NaN : Number(b.sharpeRatio);

  return {
    totalPnl,
    trades,
    wins: meta?.wins || 0,
    losses: meta?.losses || 0,
    beCount: meta?.beCount || 0,
    wr: meta?.wr || 0,
    pfText,
    // Tone follows the rounded text: 0.996 reads "1.00" and is not shown as a loss.
    pfPositive: pfText === '∞' || Number(Number(meta?.profitFactor).toFixed(2)) >= 1,
    expectancy: trades > 0 ? totalPnl / trades : 0,
    initialDeposit,
    endingBalance: initialDeposit + totalPnl,
    maxDd,
    maxDdPercent: Number(b.maxDdPercent)
      || (initialDeposit > 0 && maxDd > 0 ? Number(((maxDd / initialDeposit) * 100).toFixed(1)) : 0),
    sharpe: Number.isFinite(sharpe) ? sharpe : null,
    recovery: Number(b.recoveryFactor) || (totalPnl > 0 && maxDd > 0 ? Number((totalPnl / maxDd).toFixed(2)) : 0),
    bestTrade: Number(b.maxTradeProfit) || 0,
    worstTrade: Number(b.largestLoss) || 0,
    bestStreak: Number(b.maxConsWins) || 0,
    worstStreak: Number(b.maxConsLosses) || 0,
    tradingDays: Array.isArray(daily) ? daily.length : 0,
  };
}

/** Parsed MT5 report (from the worker) → saveBacktestUpload payload. */
export function buildUploadPayload(preview, sourceHtml) {
  return {
    currency: preview.currency,
    reportMeta: {
      symbol: preview.symbol,
      rangeFrom: preview.rangeFrom,
      rangeTo: preview.rangeTo,
      totalPnl: preview.totalPnl,
      tradeCount: preview.tradeCount,
      wins: preview.wins,
      losses: preview.losses,
      beCount: preview.beCount,
      profitFactor: preview.profitFactor,
      profitFactorInfinite: preview.profitFactorInfinite,
      breakdown: preview.breakdown || { symbol: [], session: [] },
      trades: preview.trades || [],
    },
    dailyRows: preview.daily,
    sourceHtml,
  };
}

/** Trades closed on `date` (YYYY-MM-DD), earliest first. */
export function tradesForDay(trades, date) {
  return (trades || [])
    .filter((t) => t.date === date)
    .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
}
