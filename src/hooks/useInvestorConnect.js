import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'react-toastify';
import {
  connectAndVerifyInvestorCredentials,
  removeInvestorCredentials,
  runInvestorSyncAndWait,
  updateTradingAccount,
} from '../api';
import { useAppData } from '../context/AppDataContext';
import { useDialog } from '../context/DialogContext';
import { normalizePlatform } from '../lib/accounts';
import { pickBrokerFields, withPlatform } from '../lib/brokerServer';
import {
  INVESTOR_COPY,
  connectCredentials,
  connectFormError,
  connectFormFor,
  disconnectPrompt,
  isVerifyCancelled,
} from '../lib/investorConnect';
import { SYNC_COPY, SYNC_DISMISSED, syncResultMessage } from '../lib/syncNow';

/**
 * Investor-password panel of one account: connect (verify with the bridge), sync now with a
 * progress overlay, disconnect. `onChanged` reloads the credential status.
 * - Picking the other platform saves it on the account and reloads the account list, so the
 *   page (and a later Edit) sees it.
 * - Connect and Sync now both open the progress overlay (Connect verifies, then pulls trades).
 * - The overlay closes before a "Sync failed" alert, and the sync wait stops when the panel
 *   unmounts.
 */
export function useInvestorConnect({ account, status = null, onChanged }) {
  const { alert, confirm } = useDialog();
  const { refreshTradingAccounts } = useAppData();
  const [formOpen, setFormOpen] = useState(false);
  const [editingExisting, setEditingExisting] = useState(false);
  const [form, setForm] = useState(() => connectFormFor(account?.platform));
  const [busy, setBusy] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncStage, setSyncStage] = useState(null);
  const [progressKind, setProgressKind] = useState('sync');
  const [msg, setMsg] = useState(null);
  const verifyAbortRef = useRef(null);
  const syncAbortRef = useRef(null);
  const hadVerifyFailureRef = useRef(false);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  useEffect(() => () => {
    syncAbortRef.current?.abort();
    verifyAbortRef.current?.abort();
  }, []);

  const setField = useCallback((key, value) => {
    setForm((f) => (key === 'platform' ? withPlatform(f, value) : { ...f, [key]: value }));
  }, []);

  const applyBrokerFields = useCallback((next) => {
    setForm((f) => ({ ...f, ...pickBrokerFields(next) }));
  }, []);

  function openForm(existingStatus = status) {
    const existing = existingStatus && typeof existingStatus === 'object' && ('broker_server' in existingStatus || 'login' in existingStatus)
      ? existingStatus
      : null;
    hadVerifyFailureRef.current = false;
    setEditingExisting(Boolean(existing));
    setForm(connectFormFor(account?.platform, existing, account?.broker));
    setMsg(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingExisting(false);
    setMsg(null);
    if (hadVerifyFailureRef.current) {
      hadVerifyFailureRef.current = false;
      void onChangedRef.current();
    }
  }

  function openProgress(kind, stage = null) {
    // Paint the overlay before the first network hop so Connect/Sync never feels "stuck".
    flushSync(() => {
      setBusy(true);
      setProgressKind(kind);
      setSyncStage(stage);
      setSyncModalOpen(true);
      setMsg(null);
    });
  }

  async function save(e) {
    e?.preventDefault();
    const error = connectFormError(form);
    if (error) {
      setMsg(error);
      return;
    }
    const abort = new AbortController();
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = abort;
    const platform = normalizePlatform(form.platform);
    let platformSaved = false;
    let verified = false;
    openProgress('verify', 'connecting');
    try {
      // Persist MT4/MT5 before verify so the bridge routes to the right terminal.
      if (normalizePlatform(account?.platform) !== platform) {
        await updateTradingAccount(account.id, { platform });
        platformSaved = true;
      }
      await connectAndVerifyInvestorCredentials(connectCredentials(form, account.id), { signal: abort.signal });
      if (abort.signal.aborted) return;
      verified = true;
      hadVerifyFailureRef.current = false;
      const savedToast = editingExisting ? INVESTOR_COPY.updated : INVESTOR_COPY.connected;
      setForm(connectFormFor(platform));
      setFormOpen(false);
      setEditingExisting(false);
      await onChanged();

      // First sync after a successful Connect / Update — keep the same progress overlay.
      setProgressKind('sync');
      setSyncStage('queued');
      const syncAbort = new AbortController();
      syncAbortRef.current?.abort();
      syncAbortRef.current = syncAbort;
      const result = await runInvestorSyncAndWait(account.id, {
        signal: syncAbort.signal,
        onStatus: (row) => {
          setSyncStage(row?.sync_stage || null);
          void onChangedRef.current();
        },
      });
      if (syncAbort.signal.aborted) return;
      await onChanged();
      if (result.ok) {
        toast.success(syncResultMessage(result.row?.last_sync_summary));
      } else {
        setSyncModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: result.error || SYNC_COPY.failedFallback });
      }
    } catch (err) {
      const savedToast = editingExisting ? INVESTOR_COPY.updated : INVESTOR_COPY.connected;
      if (isVerifyCancelled(err, abort.signal)) {
        setMsg(null);
      } else if (err?.message === SYNC_DISMISSED || syncAbortRef.current?.signal?.aborted) {
        // Overlay dismissed / unmounted during the post-connect sync — credentials stay connected.
        if (verified) toast.success(savedToast);
      } else if (verified) {
        await onChanged();
        setSyncModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: err.message || INVESTOR_COPY.syncFallback });
        toast.success(savedToast);
      } else {
        hadVerifyFailureRef.current = true;
        setMsg(err.message || INVESTOR_COPY.verifyFallback);
      }
    } finally {
      if (verifyAbortRef.current === abort) verifyAbortRef.current = null;
      if (syncAbortRef.current) syncAbortRef.current = null;
      setSyncModalOpen(false);
      setSyncStage(null);
      setProgressKind('sync');
      setBusy(false);
      if (platformSaved) await refreshTradingAccounts();
    }
  }

  function cancelVerify() {
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = null;
    syncAbortRef.current?.abort();
    syncAbortRef.current = null;
    setSyncModalOpen(false);
    setSyncStage(null);
    setProgressKind('sync');
    setBusy(false);
    setMsg(null);
    setFormOpen(false);
    setEditingExisting(false);
    if (hadVerifyFailureRef.current) {
      hadVerifyFailureRef.current = false;
      void onChangedRef.current();
    }
  }

  async function syncNow() {
    const abort = new AbortController();
    syncAbortRef.current?.abort();
    syncAbortRef.current = abort;
    openProgress('sync', null);
    try {
      const result = await runInvestorSyncAndWait(account.id, {
        signal: abort.signal,
        onStatus: (row) => {
          setSyncStage(row?.sync_stage || null);
          void onChangedRef.current();
        },
      });
      // Left the page while the last poll was in flight: report nothing (finally still cleans up).
      if (abort.signal.aborted) return;
      await onChanged();
      if (result.ok) {
        toast.success(syncResultMessage(result.row?.last_sync_summary));
      } else {
        setSyncModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: result.error || SYNC_COPY.failedFallback });
      }
    } catch (err) {
      // An aborted wait means the panel unmounted: nothing to report.
      if (err?.message !== SYNC_DISMISSED && !abort.signal.aborted) {
        await onChanged();
        setSyncModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: err.message || INVESTOR_COPY.syncFallback });
      }
    } finally {
      if (syncAbortRef.current === abort) syncAbortRef.current = null;
      setSyncModalOpen(false);
      setSyncStage(null);
      setProgressKind('sync');
      setBusy(false);
    }
  }

  function syncInBackground() {
    setSyncModalOpen(false);
    toast.info(progressKind === 'verify' ? INVESTOR_COPY.verifyBackground : SYNC_COPY.background);
  }

  async function disconnect() {
    if (!(await confirm(disconnectPrompt(account.name)))) return;
    setBusy(true);
    try {
      await removeInvestorCredentials(account.id);
      await onChanged();
    } catch (err) {
      await alert({ title: 'Error', message: err.message || INVESTOR_COPY.disconnectFallback });
    } finally {
      setBusy(false);
    }
  }

  return {
    form,
    setField,
    applyBrokerFields,
    formOpen,
    editingExisting,
    openForm,
    closeForm,
    busy,
    msg,
    save,
    cancelVerify,
    syncModalOpen,
    syncStage,
    progressKind,
    syncNow,
    syncInBackground,
    disconnect,
  };
}
