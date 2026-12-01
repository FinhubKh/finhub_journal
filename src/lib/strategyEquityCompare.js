import { backtestCurrency, backtestHasUpload } from './backtestView';
import { toUsdPnl } from './format';

/** Distinct line colours for up to 8 strategies on the compare chart. */
export const STRATEGY_COMPARE_COLORS = Object.freeze([
  '#7c6af0',
  '#2bb673',
  '#e8a317',
  '#e85d4c',
  '#3b9eff',
  '#d46bdf',
  '#14b8a6',
  '#f97316',
]);

/** Axis labels; include year when the range crosses years so ticks don’t look shuffled. */
export function formatCompareDayLabels(dates) {
  const years = new Set((dates || []).map((d) => String(d).slice(0, 4)).filter(Boolean));
  const multiYear = years.size > 1;
  return (dates || []).map((dateStr) => {
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-GB', multiYear
      ? { day: 'numeric', month: 'short', year: '2-digit' }
      : { day: 'numeric', month: 'short' });
  });
}

/**
 * Cumulative USD equity series for each uploaded strategy, aligned on the union of dates
 * (carry-forward). `dailyById` maps backtest id → raw `strategy_backtest_daily` rows.
 */
export function buildStrategyCompareChart(rows, dailyById = {}) {
  const strategies = (rows || [])
    .filter(backtestHasUpload)
    .slice(0, STRATEGY_COMPARE_COLORS.length)
    .map((row, i) => {
      const currency = backtestCurrency(row);
      const daily = dailyById[row.id] || [];
      const byDate = new Map();
      for (const d of daily) {
        if (!d?.date) continue;
        byDate.set(String(d.date), toUsdPnl(d.pnl_usd, currency));
      }
      return {
        id: row.id,
        name: row.name || 'Strategy',
        color: STRATEGY_COMPARE_COLORS[i % STRATEGY_COMPARE_COLORS.length],
        byDate,
      };
    })
    .filter((s) => s.byDate.size > 0);

  const dateSet = new Set();
  for (const s of strategies) {
    for (const date of s.byDate.keys()) dateSet.add(date);
  }
  const dates = [...dateSet].sort((a, b) => a.localeCompare(b));
  const labels = formatCompareDayLabels(dates);

  const series = strategies.map((s) => {
    let cum = 0;
    const values = dates.map((date) => {
      if (s.byDate.has(date)) cum += s.byDate.get(date);
      return parseFloat(cum.toFixed(2));
    });
    return { id: s.id, name: s.name, color: s.color, values };
  });

  return { labels, series, strategyCount: series.length, dayCount: dates.length };
}
