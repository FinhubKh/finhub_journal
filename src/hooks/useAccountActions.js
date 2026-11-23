import { useCallback, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  deleteTradingAccount,
  getAccountShareUrl,
  regenerateTradingAccountShareToken,
  setTradingAccountPublic,
  updateTradingAccount,
} from '../api';
import { useAppData } from '../context/AppDataContext';
import { invalidateLeaderboardCache } from '../lib/leaderboardCache';

function shareUrlOf(row) {
  return getAccountShareUrl(row) || `${window.location.origin}/share/${row?.share_token || ''}`;
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Trading-account actions shared by classic and v2 Accounts pages. Confirming is the caller's job.
 * Each action shows its own success toast and resolves true; a failure goes to
 * `onError(message)` and resolves false. `busyId` is the account an action is running for ('' when idle).
 */
export function useAccountActions({ onError } = {}) {
  const { tradingAccounts, refreshTradingAccounts, refreshTrades } = useAppData();
  const [busyId, setBusyId] = useState('');
  // Callers pass an inline onError; a ref keeps the action callbacks stable across renders.
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const run = useCallback(async (account, fallback, fn) => {
    setBusyId(account.id);
    try {
      await fn();
      return true;
    } catch (e) {
      await onErrorRef.current?.(e?.message || fallback);
      return false;
    } finally {
      // Only clear our own busy state: an overlapping action on another account keeps its own.
      setBusyId((current) => (current === account.id ? '' : current));
    }
  }, []);

  const setDefault = useCallback((account) => run(account, 'Could not update default account.', async () => {
    await Promise.all(
      tradingAccounts.map((a) => updateTradingAccount(a.id, { is_default: a.id === account.id })),
    );
    await refreshTradingAccounts();
    toast.success('Default account updated');
  }), [run, tradingAccounts, refreshTradingAccounts]);

  /** next: true publishes (and copies the new link), false unpublishes. */
  const setPublic = useCallback((account, next) => run(account, 'Could not update publish status.', async () => {
    const updated = await setTradingAccountPublic(account.id, next);
    invalidateLeaderboardCache();
    await refreshTradingAccounts();
    if (!next) {
      toast.success('Account unpublished');
      return;
    }
    toast.success((await copyToClipboard(shareUrlOf(updated))) ? 'Published — link copied' : 'Account published');
  }), [run, refreshTradingAccounts]);

  const regenerateLink = useCallback((account) => run(account, 'Could not regenerate share link.', async () => {
    const updated = await regenerateTradingAccountShareToken(account.id);
    invalidateLeaderboardCache();
    await refreshTradingAccounts();
    toast.success((await copyToClipboard(shareUrlOf(updated))) ? 'New link copied' : 'Share link regenerated');
  }), [run, refreshTradingAccounts]);

  /** Resolves false when the clipboard refused; the caller then shows the URL itself. */
  const copyLink = useCallback(async (account) => {
    const url = getAccountShareUrl(account);
    if (!url) return true;
    if (await copyToClipboard(url)) {
      toast.success('Share link copied');
      return true;
    }
    return false;
  }, []);

  const remove = useCallback((account) => run(account, 'Could not remove account.', async () => {
    await deleteTradingAccount(account);
    await refreshTradingAccounts();
    await refreshTrades();
    toast.success('Account removed');
  }), [run, refreshTradingAccounts, refreshTrades]);

  return { busyId, setDefault, setPublic, regenerateLink, copyLink, remove };
}
