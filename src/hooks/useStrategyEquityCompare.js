import { useEffect, useMemo, useState } from 'react';
import { fetchBacktestsDailyMany } from '../api/backtests';
import { backtestHasUpload } from '../lib/backtestView';
import { buildStrategyCompareChart } from '../lib/strategyEquityCompare';

/** Loads daily equity for uploaded strategies and builds the compare-chart payload. */
export function useStrategyEquityCompare(rows) {
  const uploadedIds = useMemo(
    () => (rows || []).filter(backtestHasUpload).map((r) => r.id),
    [rows],
  );
  const [dailyById, setDailyById] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (uploadedIds.length === 0) {
      setDailyById({});
      setError('');
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError('');
    fetchBacktestsDailyMany(uploadedIds)
      .then((map) => {
        if (!cancelled) setDailyById(map);
      })
      .catch((err) => {
        if (!cancelled) {
          setDailyById({});
          setError(err?.message || 'Could not load equity curves.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uploadedIds.join('|')]);

  const chart = useMemo(
    () => buildStrategyCompareChart(rows, dailyById),
    [rows, dailyById],
  );

  return { ...chart, loading, error, uploadedCount: uploadedIds.length };
}
