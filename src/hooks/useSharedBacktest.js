import { useEffect, useMemo, useState } from 'react';
import { fetchSharedBacktest } from '../api/backtests';
import { backtestMeta } from '../lib/backtestView';
import { dailyRowsForCalendar } from '../lib/mt5BacktestParse';

/** A shared (public) backtest by token: the raw row, its meta and calendar-ready daily rows. */
export function useSharedBacktest(token) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchSharedBacktest(token)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load shared strategy.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const row = data?.backtest ?? null;
  const meta = useMemo(() => backtestMeta(row), [row]);
  const calendarDaily = useMemo(() => dailyRowsForCalendar(data?.daily), [data?.daily]);

  return {
    loading,
    error,
    row,
    meta,
    calendarDaily,
    currency: meta?.currency === 'cent' ? 'cent' : 'usd',
  };
}
