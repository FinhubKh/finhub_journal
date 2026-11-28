import { useCallback, useMemo, useState } from 'react';
import { EMPTY_YEAR_BUCKETS, bucketDailyByMonth, yearsFromDates } from '../lib/calendarCells';
import { shiftMonth } from '../lib/calendarView';

const NO_OVERRIDES = Object.freeze({});

/**
 * Year/month calendar over a backtest's daily rows. Returns the same shape as useCalendarData
 * (without manual-PnL editing) so the v2 YearGrid / MonthDetail render it, plus:
 *   years   – years that have data (oldest first); the v2 picker only offers these
 *   openDay – (date, row) => void, called for days with trades
 * When the data changes and the selected year has none, it jumps to the latest year with data.
 */
export function useBacktestCalendar({ daily, loading, denomination, onOpenDay }) {
  const years = useMemo(() => yearsFromDates(daily), [daily]);
  const [screen, setScreen] = useState('year');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  // Compared by content, so a caller passing a fresh `daily` array each render cannot loop.
  const yearsKey = years.join(',');
  const [seenKey, setSeenKey] = useState(null);

  // Adjusting state during render (React's documented pattern) so a year without data never paints.
  // Only on a data change: navigating past the data no longer bounces back to the year view.
  if (seenKey !== yearsKey) {
    setSeenKey(yearsKey);
    if (!years.includes(year)) {
      setYear(years[years.length - 1]);
      setScreen('year');
    }
  }

  const yearDays = useMemo(
    () => (loading ? EMPTY_YEAR_BUCKETS : bucketDailyByMonth(daily, year)),
    [daily, year, loading],
  );

  const moveMonth = useCallback((delta) => {
    const next = shiftMonth(year, month, delta);
    setYear(next.year);
    setMonth(next.month);
  }, [year, month]);

  const openMonth = useCallback((m) => {
    setMonth(m);
    setScreen('detail');
  }, []);
  const backToYear = useCallback(() => setScreen('year'), []);
  const prevMonth = useCallback(() => moveMonth(-1), [moveMonth]);
  const nextMonth = useCallback(() => moveMonth(1), [moveMonth]);

  return {
    screen,
    year,
    setYear,
    month,
    years,
    yearDays,
    monthDays: yearDays[month] || [],
    overrideMap: NO_OVERRIDES,
    useOverrides: false,
    denomination,
    loading,
    openMonth,
    backToYear,
    prevMonth,
    nextMonth,
    openDay: onOpenDay,
  };
}
