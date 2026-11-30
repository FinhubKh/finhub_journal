import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { listInvestorCredentialsStatus, runInvestorSyncAndWait } from '../api';
import { useAppData } from '../context/AppDataContext';
import { useAppPath } from '../context/BasePathContext';
import { useDialog } from '../context/DialogContext';
import {
  SYNC_COPY,
  SYNC_DISMISSED,
  connectInvestorMessage,
  syncButtonTitle,
  syncStatusSummary,
} from '../lib/syncNow';

/**
 * "Sync now" for the viewed account through the investor-password bridge.
 * `run()` starts a sync and opens the progress overlay; `background()` hides the overlay while
 * the wait continues. The overlay closes before a "Sync failed" alert (it used to cover it), and
 * nothing reloads after the component unmounts mid-sync.
 */
export function useSyncNow() {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { alert } = useDialog();
  const { viewMode, activeAccount, refreshTrades, tradesEpoch } = useAppData();
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [investorStatus, setInvestorStatus] = useState(null);
  const syncAbortRef = useRef(null);
  const mountedRef = useRef(true);

  const singleAccount = Boolean(viewMode === 'account' && activeAccount);
  const hasInvestor = Boolean(investorStatus);

  const reloadStatus = useCallback(async (alive = () => true) => {
    if (viewMode !== 'account' || !activeAccount?.id) {
      if (alive()) {
        setInvestorStatus(null);
        setLoadingStatus(false);
      }
      return null;
    }
    if (alive()) setLoadingStatus(true);
    try {
      const rows = await listInvestorCredentialsStatus();
      if (!alive()) return null;
      const row = rows.find((r) => r.trading_account_id === activeAccount.id) || null;
      setInvestorStatus(row);
      return row;
    } catch {
      if (alive()) {
        setInvestorStatus(null);
        toast.error(SYNC_COPY.statusLoadFailed, { toastId: 'sync-status-error' });
      }
      return null;
    } finally {
      if (alive()) setLoadingStatus(false);
    }
  }, [viewMode, activeAccount?.id]);

  // tradesEpoch bumps on refresh (incl. tab focus), so background auto-syncs show up here too.
  useEffect(() => {
    let cancelled = false;
    void reloadStatus(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [reloadStatus, tradesEpoch]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      syncAbortRef.current?.abort();
    };
  }, []);

  async function run() {
    if (busy) return;
    if (!singleAccount) {
      toast.info(SYNC_COPY.switchAccount);
      return;
    }
    if (loadingStatus) {
      toast.info(SYNC_COPY.checking);
      return;
    }
    if (!hasInvestor) {
      toast.info(connectInvestorMessage(activeAccount.name));
      navigate(appPath('/dashboard/accounts'));
      return;
    }

    const abort = new AbortController();
    syncAbortRef.current?.abort();
    syncAbortRef.current = abort;
    // Paint the overlay before the first network hop.
    flushSync(() => {
      setBusy(true);
      setModalOpen(true);
    });
    try {
      const result = await runInvestorSyncAndWait(activeAccount.id, {
        signal: abort.signal,
        onStatus: setInvestorStatus,
      });
      // The button may have unmounted (or a newer sync replaced this one) during the last poll.
      if (abort.signal.aborted) return;
      await refreshTrades();
      if (result.ok) {
        toast.success(SYNC_COPY.success);
      } else {
        setModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: result.error || SYNC_COPY.failedFallback });
      }
    } catch (err) {
      // An aborted wait means the button unmounted (or a newer sync replaced it): nothing to report.
      if (err?.message !== SYNC_DISMISSED && !abort.signal.aborted) {
        await refreshTrades().catch(() => {});
        setModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: err.message || SYNC_COPY.errorFallback });
      }
    } finally {
      if (syncAbortRef.current === abort) syncAbortRef.current = null;
      setModalOpen(false);
      setBusy(false);
      if (mountedRef.current) await reloadStatus(() => mountedRef.current);
    }
  }

  function background() {
    setModalOpen(false);
    toast.info(SYNC_COPY.background);
    // Keep waiting: do not abort. The user can navigate while polling continues.
  }

  const platform = activeAccount?.platform;
  return {
    activeAccount,
    singleAccount,
    hasInvestor,
    busy,
    modalOpen,
    loadingStatus,
    investorStatus,
    run,
    background,
    title: syncButtonTitle({ singleAccount, loadingStatus, hasInvestor, busy, platform }),
    summary: syncStatusSummary({ singleAccount, hasInvestor, loadingStatus, busy, status: investorStatus, platform }),
  };
}
