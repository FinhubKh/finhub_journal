import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { deleteBacktest, listBacktests } from '../api/backtests';
import { deleteAllStrategyEa } from '../api/strategyEa';
import { useAppData } from '../context/AppDataContext';
import { sortByPnl, sortNewest } from '../lib/backtestView';

/** Strategy list shared by classic BacktestsPage and the v2 Backtests page. */
export function useBacktests() {
  const { limits } = useAppData();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows((await listBacktests()) || []);
    } catch (err) {
      setError(err?.message || 'Could not load strategies.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const remove = useCallback(async (id) => {
    try {
      await deleteBacktest(id);
      // The EA lives in Storage, not under the row's cascade; a leftover file is harmless.
      deleteAllStrategyEa(id).catch(() => {});
      setRows((prev) => prev.filter((r) => r.id !== id));
      toast.success('Strategy deleted');
    } catch (err) {
      toast.error(err?.message || 'Could not delete strategy.');
    }
  }, []);

  const newest = useMemo(() => sortNewest(rows), [rows]);
  const ranked = useMemo(() => sortByPnl(rows), [rows]);
  const max = limits.maxBacktests;

  return { rows, newest, ranked, loading, error, reload, remove, max, atLimit: rows.length >= max };
}
