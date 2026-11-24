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
  // Each request gets a number; only the latest one may update state. This drops replies that
  // arrive out of order, or that belong to an account we have since switched away from.
  const seqRef = useRef(0);

  const reload = useCallback(async () => {
    if (!accountId) return;
    const seq = ++seqRef.current;
    try {
      const investors = await listInvestorCredentialsStatus();
      if (seq !== seqRef.current) return;
      setStatus(investors.find((r) => r.trading_account_id === accountId) || null);
    } catch {
      if (seq !== seqRef.current) return;
      setStatus(null);
      toast.error('Could not load sync status — check your connection and try again.', { toastId: 'sync-status-error' });
    }
  }, [accountId]);

  useEffect(() => {
    seqRef.current += 1; // a reply for the previous account must not land
    setStatus(null);
  }, [accountId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  return { status, reload };
}
