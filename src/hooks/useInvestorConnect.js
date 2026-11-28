import { useCallback, useEffect, useRef, useState } from 'react';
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
import { SYNC_COPY, SYNC_DISMISSED } from '../lib/syncNow';

/**
 * Investor-password panel of one account: connect (verify with the bridge), sync now with a
 * progress overlay, disconnect. `onChanged` reloads the credential status.
 * - Picking the other platform saves it on the account and reloads the account list, so the
 *   page (and a later Edit) sees it.
 * - The overlay closes before a "Sync failed" alert, and the sync wait stops when the panel
 *   unmounts.
 */
export function useInvestorConnect({ account, onChanged }) {
  const { alert, confirm } = useDialog();
  const { refreshTradingAccounts } = useAppData();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(() => connectFormFor(account?.platform));
  const [busy, setBusy] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncStage, setSyncStage] = useState(null);
  const [msg, setMsg] = useState(null);
  const verifyAbortRef = useRef(null);
  const syncAbortRef = useRef(null);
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

  function openForm() {
    setForm(connectFormFor(account?.platform));
    setMsg(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
  }

  async function save(e) {
    e?.preventDefault();
    const error = connectFormError(form);
    if (error) {
      setMsg(error);
      return;
    }
    setBusy(true);
    setMsg(null);
    const abort = new AbortController();
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = abort;
    const platform = normalizePlatform(form.platform);
    let platformSaved = false;
    try {
      // Persist MT4/MT5 before verify so the bridge routes to the right terminal.
      if (normalizePlatform(account?.platform) !== platform) {
        await updateTradingAccount(account.id, { platform });
        platformSaved = true;
      }
      await connectAndVerifyInvestorCredentials(connectCredentials(form, account.id), { signal: abort.signal });
      setForm(connectFormFor(platform));
      setFormOpen(false);
      await onChanged();
      toast.success(INVESTOR_COPY.connected);
    } catch (err) {
      setMsg(isVerifyCancelled(err, abort.signal) ? null : err.message || INVESTOR_COPY.verifyFallback);
    } finally {
      if (verifyAbortRef.current === abort) verifyAbortRef.current = null;
      setBusy(false);
      if (platformSaved) await refreshTradingAccounts();
    }
  }

  function cancelVerify() {
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = null;
    setBusy(false);
    setMsg(null);
    setFormOpen(false);
  }

  async function syncNow() {
    const abort = new AbortController();
    syncAbortRef.current?.abort();
    syncAbortRef.current = abort;
    setBusy(true);
    setSyncModalOpen(true);
    setSyncStage(null);
    setMsg(null);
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
        toast.success(SYNC_COPY.success);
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
      setBusy(false);
    }
  }

  function syncInBackground() {
    setSyncModalOpen(false);
    toast.info(SYNC_COPY.background);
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
    openForm,
    closeForm,
    busy,
    msg,
    save,
    cancelVerify,
    syncModalOpen,
    syncStage,
    syncNow,
    syncInBackground,
    disconnect,
  };
}
