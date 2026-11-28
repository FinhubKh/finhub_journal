import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import {
  fetchBacktest,
  fetchBacktestDaily,
  getBacktestShareUrl,
  regenerateBacktestShareToken,
  setBacktestPublic,
} from '../api/backtests';
import { backtestHasUpload, backtestMeta } from '../lib/backtestView';
import { dailyRowsForCalendar } from '../lib/mt5BacktestParse';

/** One strategy (row + daily rows) with publish / share-link actions. Shared by classic and v2. */
export function useBacktestDetail(backtestId) {
  const [row, setRow] = useState(null);
  const [daily, setDaily] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!backtestId) return undefined;
    let cancelled = false;
    setLoading(true);
    setRow(null);
    setDaily([]);
    setError('');
    (async () => {
      try {
        const next = await fetchBacktest(backtestId);
        if (cancelled) return;
        setRow(next);
        const days = await fetchBacktestDaily(backtestId);
        if (!cancelled) setDaily(days || []);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Could not load backtest.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backtestId]);

  /** Re-read the row and daily rows (after a report is saved). Throws on failure. */
  const reload = useCallback(async () => {
    const [next, days] = await Promise.all([fetchBacktest(backtestId), fetchBacktestDaily(backtestId)]);
    setRow(next);
    setDaily(days || []);
  }, [backtestId]);

  const togglePublic = useCallback(async () => {
    if (!row) return;
    setBusy(true);
    try {
      const updated = await setBacktestPublic(backtestId, !row.is_public);
      setRow(updated);
      toast.success(updated.is_public ? 'Backtest published' : 'Backtest is now private');
    } catch (e) {
      toast.error(e?.message || 'Could not change public visibility.');
    } finally {
      setBusy(false);
    }
  }, [backtestId, row]);

  /** New share token; the old link stops working. Callers confirm first. */
  const regenerateLink = useCallback(async () => {
    setBusy(true);
    try {
      setRow(await regenerateBacktestShareToken(backtestId));
      toast.success('Share link regenerated');
    } catch (e) {
      toast.error(e?.message || 'Could not regenerate share link.');
    } finally {
      setBusy(false);
    }
  }, [backtestId]);

  const shareUrl = getBacktestShareUrl(row);

  /** Copies the share link; falls back to a prompt. Resolves true only if the clipboard write worked. */
  const copyLink = useCallback(async () => {
    if (!shareUrl) return false;
    try {
      await navigator.clipboard.writeText(shareUrl);
      return true;
    } catch {
      window.prompt('Copy this link:', shareUrl);
      return false;
    }
  }, [shareUrl]);

  const meta = useMemo(() => backtestMeta(row), [row]);
  const calendarDaily = useMemo(() => dailyRowsForCalendar(daily), [daily]);

  return {
    row,
    meta,
    calendarDaily,
    loading,
    error,
    busy,
    notFound: !loading && !row && !error,
    // Same rule as the list ("Awaiting report" there means the empty state here).
    hasUpload: backtestHasUpload(row),
    currency: meta?.currency ?? 'usd',
    isPublic: Boolean(row?.is_public),
    shareUrl,
    reload,
    togglePublic,
    regenerateLink,
    copyLink,
  };
}
