import { useEffect, useRef, useState } from 'react';
import { refreshAccountRiskEligibility } from '../api';
import { siacRefreshTargets } from '../lib/siacView';

/**
 * Computes the stored eligibility of accounts that have a track but no snapshot yet, then
 * calls onChanged (which reloads the accounts). Runs again when `key` changes. Returns true
 * while it runs. A run that a newer key replaces clears the flag too, so the panel never
 * stays on "Refreshing…".
 */
export function useSiacRefresh(accounts, key, { onChanged, onError } = {}) {
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef({ accounts, onChanged, onError });
  latest.current = { accounts, onChanged, onError };

  useEffect(() => {
    const targets = siacRefreshTargets(latest.current.accounts);
    if (!targets.length) return undefined;

    let cancelled = false;
    setRefreshing(true);
    (async () => {
      try {
        await refreshAccountRiskEligibility(targets.map((a) => a.id));
        if (!cancelled) await latest.current.onChanged?.();
      } catch (err) {
        if (!cancelled) latest.current.onError?.(err);
      } finally {
        if (!cancelled) setRefreshing(false);
      }
    })();

    return () => {
      cancelled = true;
      setRefreshing(false);
    };
  }, [key]);

  return refreshing;
}
