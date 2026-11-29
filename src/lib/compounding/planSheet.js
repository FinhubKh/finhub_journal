/**
 * A plan's "Trading plan" sheet and P&L calendar: row display fields, log messages, calendar cells.
 * Shared by classic (CompoundingSpreadsheet, CompoundingPnLCalendar) and v2 (PlanSheet, PlanCalendar).
 */
import { aggregateTradesByDate, formatLocalDate, getCalendarWeekRows } from './calendarPnL.js';
import { formatMoney } from './formatMoney.js';

/** Most rows the sheet projects (logged + projected). */
export const PLAN_SHEET_ROWS = 500;

export const SHEET_STATUS_LABELS = { completed: 'Done', current: 'Next', pending: 'Pending' };

export const CALENDAR_WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Display fields for one buildSpreadsheetRows row.
 * - tone: 'current' | 'win' | 'loss' | 'projection' | 'none'
 * - actions: 'log' (the next trade: Win / Loss / Breakeven), 'edit' (a logged trade: Win / Loss) or 'none'
 * - dayPnl: the day's aggregate for a logged trade's date, or the logging date on the next row;
 *   pending rows have no date, so none.
 */
export function sheetRowView(row, selectedLogDate, dayByDate) {
  const completed = row.status === 'completed';
  const current = row.status === 'current';
  const balanceAfter = completed && row.balanceAfterActual !== undefined ? row.balanceAfterActual : row.balanceAfterWin;
  let dayDate = null;
  if (completed) dayDate = row.date;
  else if (current) dayDate = selectedLogDate;
  const day = dayDate ? dayByDate[dayDate] : null;

  let tone = 'none';
  if (current) tone = 'current';
  else if (completed && row.result === 'win') tone = 'win';
  else if (completed && row.result === 'loss') tone = 'loss';
  else if (row.isProjection) tone = 'projection';

  let dateText = '—';
  if (completed && row.date) dateText = row.date;
  else if (current) dateText = selectedLogDate;

  let actions = 'none';
  if (current) actions = 'log';
  else if (completed && row.tradeId) actions = 'edit';

  return {
    key: `${row.tradeNumber}-${row.tradeId ?? 'proj'}`,
    dateText,
    balanceAfter,
    /** Sign for the "After win" colour: the real change on a logged row, 0 otherwise. */
    afterChange: completed ? balanceAfter - row.balanceBefore : 0,
    tone,
    actions,
    dayPnl: day && day.trades > 0 ? day : null,
  };
}

/**
 * Why the next trade cannot be logged on `date`, or null. A cleared "Logging for" field gives '';
 * sending that makes the server reject the trade with a raw error, so the sheet asks instead
 * (rather than silently logging on today, which the user did not pick).
 */
export function logDateError(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) ? null : 'Pick a date to log this trade';
}

/** Toast after logging a result: "2026-11-02: win · $10.00". `preview` is the trade's nextTradePreview. */
export function logResultMessage(date, result, preview) {
  let pl = 0;
  if (result === 'win') pl = preview.targetProfit;
  else if (result === 'loss') pl = -preview.riskAmount;
  return `${date}: ${result} · ${formatMoney(pl)}`;
}

export function tradesLoggedLabel(count) {
  return `${count} trade${count === 1 ? '' : 's'} logged`;
}

/** 'YYYY-MM-DD' → the first of that month (local); today's month for anything else. */
export function monthStart(dateStr) {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(dateStr || ''));
  if (!m) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, 1);
}

/**
 * Cells for a Sunday-first month grid (month is 0-based). Blank cells pad the weeks.
 * `dailyData` maps 'YYYY-MM-DD' → an aggregateTradesByDate entry.
 */
export function calendarCells(year, month, dailyData, selectedDate, today) {
  return getCalendarWeekRows(year, month).flat().map((day, idx) => {
    if (day === null) return { key: `empty-${idx}`, blank: true };
    const date = formatLocalDate(new Date(year, month, day));
    return {
      key: date,
      blank: false,
      day,
      date,
      entry: dailyData[date] ?? null,
      selected: date === selectedDate,
      today: date === today,
    };
  });
}

/** The selected day's totals across all trades (not only the month on screen), or null. */
export function selectedDayEntry(trades, date) {
  return aggregateTradesByDate(trades)[date] ?? null;
}

/** "Next step from plan: win $12.00 / risk -$2.00". `preview` is nextTradePreview. */
export function nextStepLine(preview) {
  return `Next step from plan: win ${formatMoney(preview.targetProfit)} / risk ${formatMoney(-preview.riskAmount)}`;
}
