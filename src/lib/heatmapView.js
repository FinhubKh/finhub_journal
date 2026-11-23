import { MONTHS_SHORT, bucketDailyByMonth, periodTotals, yearsFromDates } from './calendarCells.js';
import { fmtPnlStrict } from './format.js';

/** 'none' (no activity) | 'good' | 'bad' | 'flat' (activity, zero PnL). */
export function heatTone(pnl, hasActivity) {
  if (!hasActivity) return 'none';
  if (pnl > 0) return 'good';
  if (pnl < 0) return 'bad';
  return 'flat';
}

/** Short PnL for small cells: thousands become "+1.5k" / "−12k" (U+2212 minus). */
export function compactPnl(pnl, denomination) {
  const abs = Math.abs(pnl);
  if (abs >= 1000) {
    const signed = pnl >= 0 ? '+' : '−';
    return `${signed}${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  }
  return fmtPnlStrict(pnl, denomination);
}

/** Daily rows → newest-first years, each with 12 month cells and year totals. */
export function heatmapYears(daily) {
  const rows = daily || [];
  if (rows.length === 0) return [];
  const years = [...yearsFromDates(rows)].sort((a, b) => b - a);

  return years.map((year) => {
    const buckets = bucketDailyByMonth(rows, year);
    let pnl = 0;
    let trades = 0;
    let wins = 0;
    const months = MONTHS_SHORT.map((label, i) => {
      const month = i + 1;
      const totals = periodTotals(buckets[month] || [], {}, false, `${year}-${String(month).padStart(2, '0')}`);
      pnl += totals.pnl;
      trades += totals.trades;
      wins += totals.wins;
      const hasActivity = totals.trades > 0 || totals.pnl !== 0;
      return { month, label, pnl: totals.pnl, trades: totals.trades, hasActivity, tone: heatTone(totals.pnl, hasActivity) };
    });
    return {
      year,
      months,
      pnl,
      trades,
      winRate: trades > 0 ? Math.round((wins / trades) * 100) : 0,
      tone: heatTone(pnl, true),
    };
  });
}

/** Tooltip / accessible label for one month cell. */
export function heatCellLabel(month, year, denomination) {
  return month.hasActivity
    ? `${month.label} ${year}: ${fmtPnlStrict(month.pnl, denomination)} · ${month.trades} trades`
    : `${month.label} ${year}: no trades`;
}
