import {
  dateString,
  isWeekendDateString,
  mondayFirstIndex,
  monthPrefix,
  periodTotals,
  rowActive,
  rowPnl,
  rowTrades,
  rowsToMap,
} from './calendarCells.js';
import { toneFromPnl } from './dailyPnl.js';

/** Local calendar date as YYYY-MM-DD (not UTC, so "today" is correct in every timezone). */
export function todayString(now = new Date()) {
  return dateString(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Move `delta` months from (year, month), wrapping across years. month is 1–12. */
export function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Years for the picker: next year down to 12 years back (newest first), plus the selected year. */
export function yearOptions(currentYear, selectedYear = currentYear) {
  const years = new Set();
  for (let y = currentYear + 1; y >= currentYear - 12; y--) years.add(y);
  years.add(selectedYear);
  return [...years].sort((a, b) => b - a);
}

/** Years for a picker limited to a fixed list (e.g. years with data), plus the selected year; newest first. */
export function yearChoices(years, selectedYear) {
  return [...new Set([...(years || []), selectedYear])].sort((a, b) => b - a);
}

/**
 * The year `delta` (±1) steps away from `year`. Without a list it is plain arithmetic.
 * With a list it steps through the list (plus `year`) and returns null past either end.
 */
export function stepYear(year, delta, years = null) {
  if (!years) return year + delta;
  const oldestFirst = yearChoices(years, year).reverse();
  const i = oldestFirst.indexOf(year) + delta;
  return i >= 0 && i < oldestFirst.length ? oldestFirst[i] : null;
}

/**
 * PnL / trades / win rate for one month. winRate is null when no real trades were closed.
 * `trades` follows the manual-PnL counts in portfolio view; `actualTrades` is real trades only.
 */
export function monthSummary({ year, month, days, overrideMap = {}, useOverrides = false }) {
  const prefix = monthPrefix(year, month);
  const totals = periodTotals(days, overrideMap, useOverrides, prefix);
  const hasActivity = totals.trades > 0
    || (useOverrides && Object.keys(overrideMap).some((d) => d.startsWith(prefix)));
  return {
    pnl: totals.pnl,
    trades: totals.trades,
    actualTrades: totals.actualTrades,
    hasActivity,
    winRate: totals.actualTrades > 0 ? Math.round((totals.wins / totals.actualTrades) * 100) : null,
  };
}

/** Months (1–12) in `year` that have trades (or manual daily PnL entries in portfolio view). */
export function activeMonthsInYear({ year, yearDays = {}, overrideMap = {}, useOverrides = false }) {
  const months = [];
  for (let month = 1; month <= 12; month++) {
    const summary = monthSummary({
      year,
      month,
      days: yearDays[month] || [],
      overrideMap,
      useOverrides,
    });
    if (summary.hasActivity) months.push(month);
  }
  return months;
}

/** The active week with the highest PnL (from buildMonthWeeks), or null. */
export function bestWeek(weeks) {
  let best = null;
  for (const week of weeks) {
    if (week.weekActive && (best == null || week.weekPnl > best.weekPnl)) best = week;
  }
  return best;
}

/** Display model for one day. Overrides only apply when useOverrides (portfolio view). */
export function dayCell(ds, { dayMap, overrideMap = {}, useOverrides = false, today = null }) {
  const row = dayMap[ds];
  const override = useOverrides ? overrideMap[ds] ?? null : null;
  const pnl = rowPnl(row, override);
  const active = rowActive(row, override);
  return {
    ds,
    day: Number(ds.slice(8, 10)),
    row,
    override,
    pnl,
    trades: rowTrades(row, override),
    active,
    tone: toneFromPnl(pnl, active),
    manual: Boolean(override),
    weekend: isWeekendDateString(ds),
    isToday: ds === today,
  };
}

/** Monday-first Mon–Fri mini calendar: leading blanks + one dayCell per weekday (no Sat/Sun). */
export function miniMonth({ year, month, days, overrideMap = {}, useOverrides = false, today = null }) {
  const dayMap = rowsToMap(days);
  const leadingFull = mondayFirstIndex(new Date(year, month - 1, 1).getDay());
  // Sat/Sun starts land on the next Monday with no weekday blanks.
  const leading = leadingFull >= 5 ? 0 : leadingFull;
  const count = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = 1; i <= count; i++) {
    const ds = dateString(year, month, i);
    if (isWeekendDateString(ds)) continue;
    cells.push(dayCell(ds, { dayMap, overrideMap, useOverrides, today }));
  }
  return { leading, cells };
}
