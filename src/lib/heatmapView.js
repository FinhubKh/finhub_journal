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

/** Discrete heat intensity 0..4 (0 = no PnL, 1..4 = sqrt-scaled magnitude vs peak month). */
export function heatLevel(pnl, maxAbs) {
  const abs = Math.abs(Number(pnl) || 0);
  if (abs <= 0 || !maxAbs || maxAbs <= 0) return 0;
  const ratio = Math.sqrt(Math.min(1, abs / maxAbs));
  if (ratio <= 0.35) return 1;
  if (ratio <= 0.62) return 2;
  if (ratio <= 0.84) return 3;
  return 4;
}

/** Daily rows → newest-first years, each with 12 month cells and year totals. */
export function heatmapYears(daily) {
  const rows = daily || [];
  if (rows.length === 0) return [];
  const years = [...yearsFromDates(rows)].sort((a, b) => b - a);

  let maxAbs = 0;
  const built = years.map((year) => {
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
      const abs = Math.abs(totals.pnl);
      if (abs > maxAbs) maxAbs = abs;
      return {
        month,
        label,
        pnl: totals.pnl,
        trades: totals.trades,
        wins: totals.wins,
        winRate: totals.trades > 0 ? Math.round((totals.wins / totals.trades) * 100) : 0,
        hasActivity,
        tone: heatTone(totals.pnl, hasActivity),
      };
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

  return built.map((y) => ({
    ...y,
    months: y.months.map((m) => ({
      ...m,
      level: m.hasActivity ? heatLevel(m.pnl, maxAbs) : 0,
    })),
  }));
}

/** Aggregate monthly performance metrics across all heatmap years. */
export function heatmapSummary(years) {
  const list = Array.isArray(years) ? years : [];
  let activeMonths = 0;
  let greenMonths = 0;
  let redMonths = 0;
  let flatMonths = 0;
  let totalPnl = 0;
  let totalTrades = 0;
  let bestMonth = null;
  let worstMonth = null;

  for (const y of list) {
    for (const m of y.months || []) {
      if (!m.hasActivity) continue;
      activeMonths += 1;
      totalPnl += m.pnl;
      totalTrades += m.trades;
      if (m.pnl > 0) greenMonths += 1;
      else if (m.pnl < 0) redMonths += 1;
      else flatMonths += 1;

      const entry = { year: y.year, month: m.month, label: m.label, pnl: m.pnl, trades: m.trades };
      if (!bestMonth || entry.pnl > bestMonth.pnl) bestMonth = entry;
      if (!worstMonth || entry.pnl < worstMonth.pnl) worstMonth = entry;
    }
  }

  return {
    activeMonths,
    greenMonths,
    redMonths,
    flatMonths,
    totalPnl,
    totalTrades,
    avgMonthPnl: activeMonths > 0 ? totalPnl / activeMonths : 0,
    bestMonth,
    worstMonth,
  };
}

/** Tooltip / accessible label for one month cell. */
export function heatCellLabel(month, year, denomination) {
  return month.hasActivity
    ? `${month.label} ${year}: ${fmtPnlStrict(month.pnl, denomination)} · ${month.trades} trades`
    : `${month.label} ${year}: no trades`;
}
