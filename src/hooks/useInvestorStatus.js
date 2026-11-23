import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { listInvestorCredentialsStatus } from '../api';

/**
 * Investor (read-only) credential status for one account, or null when not connected.
 * Reloads when `refreshKey` changes (classic passes the account count).
 * Switching accounts clears the previous status, and a late reply for another account is ignored.
 */
export function useInvestorStatus(accountId, refreshKey) {
  const [status, setStatus] = useState(null);
  const currentIdRef = useRef(accountId);
  currentIdRef.current = accountId;

  const reload = useCallback(async () => {
    if (!accountId) return;
    try {
      const investors = await listInvestorCredentialsStatus();
      if (currentIdRef.current !== accountId) return;
      setStatus(investors.find((r) => r.trading_account_id === accountId) || null);
    } catch {
      if (currentIdRef.current !== accountId) return;
      setStatus(null);
      toast.error('Could not load sync status — check your connection and try again.', { toastId: 'sync-status-error' });
    }
  }, [accountId]);

  useEffect(() => {
    setStatus(null);
  }, [accountId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  return { status, reload };
}
