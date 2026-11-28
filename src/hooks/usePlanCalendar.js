import { useMemo, useState } from 'react';
import { formatLocalDate, getMonthSummaryFromTrades } from '../lib/compounding/calendarPnL';
import { calendarCells, monthStart, selectedDayEntry } from '../lib/compounding/planSheet';
import { nextTradePreview } from '../lib/compounding/planView';

/**
 * The plan's P&L calendar: the month on screen (it opens on the selected date's month), its day
 * cells, the selected day's totals (from all trades) and the next trade's preview.
 */
export function usePlanCalendar({ trades, config, selectedDate }) {
  const [currentDate, setCurrentDate] = useState(() => monthStart(selectedDate));
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const today = formatLocalDate(new Date());
  const dailyData = useMemo(() => getMonthSummaryFromTrades(trades, year, month), [trades, year, month]);
  const cells = useMemo(
    () => calendarCells(year, month, dailyData, selectedDate, today),
    [year, month, dailyData, selectedDate, today],
  );
  const selectedEntry = useMemo(() => selectedDayEntry(trades, selectedDate), [trades, selectedDate]);
  const preview = nextTradePreview(config, trades);

  const changeMonth = (delta) => {
    setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() + delta, 1));
  };

  return {
    monthName,
    cells,
    selectedEntry,
    preview,
    prevMonth: () => changeMonth(-1),
    nextMonth: () => changeMonth(1),
  };
}
