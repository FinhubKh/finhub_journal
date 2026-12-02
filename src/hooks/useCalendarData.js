import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchDailyPnlByYear } from '../api';
import { useAppData } from '../context/AppDataContext';
import { viewPnlDenomination } from '../lib/accounts';
import { EMPTY_YEAR_BUCKETS, bucketDailyByMonth } from '../lib/calendarCells';
import { shiftMonth } from '../lib/calendarView';
import { overridesToMap } from '../lib/dailyPnl';

/**
 * Calendar state shared by classic CalendarPage and the v2 Calendar:
 * year/month navigation, daily rows bucketed by month, manual-PnL overrides
 * (portfolio view only) and the day being edited.
 */
export function useCalendarData() {
  const { journalDaily, viewMode, activeAccount, dataLoading, refreshTrades } = useAppData();
  const useOverrides = viewMode === 'portfolio';
  const denomination = viewPnlDenomination(viewMode, activeAccount);

  const [screen, setScreen] = useState('year');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [overrideMap, setOverrideMap] = useState({});
  // Start "loading" in portfolio view so the first paint shows skeletons, not a flash of data.
  const [loadingOverrides, setLoadingOverrides] = useState(() => viewMode === 'portfolio');
  const [editDay, setEditDay] = useState(null);
  const [viewDay, setViewDay] = useState(null);

  const yearDays = useMemo(
    () => (dataLoading ? EMPTY_YEAR_BUCKETS : bucketDailyByMonth(journalDaily, year)),
    [journalDaily, year, dataLoading],
  );
  const monthDays = yearDays[month] || [];

  useEffect(() => {
    if (!useOverrides) {
      setOverrideMap({});
      setLoadingOverrides(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingOverrides(true);
    (async () => {
      try {
        const rows = await fetchDailyPnlByYear(year);
        if (!cancelled) setOverrideMap(overridesToMap(rows));
      } catch {
        if (!cancelled) setOverrideMap({});
      } finally {
        if (!cancelled) setLoadingOverrides(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [year, useOverrides]);

  const handleDailySaved = useCallback(async () => {
    if (useOverrides) {
      try {
        const rows = await fetchDailyPnlByYear(year);
        setOverrideMap(overridesToMap(rows));
      } catch {
        setOverrideMap({});
      }
    }
    await refreshTrades();
  }, [useOverrides, year, refreshTrades]);

  const moveMonth = useCallback((delta) => {
    const next = shiftMonth(year, month, delta);
    setYear(next.year);
    setMonth(next.month);
  }, [year, month]);

  return {
    screen,
    year,
    setYear,
    month,
    yearDays,
    monthDays,
    overrideMap,
    useOverrides,
    denomination,
    loading: dataLoading || (useOverrides && loadingOverrides),
    editDay,
    viewDay,
    openMonth: useCallback((m) => {
      setMonth(m);
      setScreen('detail');
    }, []),
    backToYear: useCallback(() => setScreen('year'), []),
    prevMonth: useCallback(() => moveMonth(-1), [moveMonth]),
    nextMonth: useCallback(() => moveMonth(1), [moveMonth]),
    openDay: useCallback((date, row) => setViewDay({
      date,
      pnl: Number(row?.pnl) || 0,
      trades: Number(row?.trades) || 0,
    }), []),
    closeDay: useCallback(() => setViewDay(null), []),
    openDayEditor: useCallback((date, row, override) => setEditDay({
      date,
      tradesSum: Number(row?.pnl) || 0,
      tradeCount: Number(row?.trades) || 0,
      override,
    }), []),
    closeDayEditor: useCallback(() => setEditDay(null), []),
    handleDailySaved,
  };
}
