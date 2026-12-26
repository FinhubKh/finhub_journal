import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { fetchMyEntitlements } from '../api/entitlements';
import { UNMANAGED_ENTITLEMENTS, hasFeature, limitFor, normalizeEntitlements, withinLimit } from '../lib/entitlements';
import { useAuth } from './AuthContext';

const EntitlementsContext = createContext(null);

/** Loads the signed-in user's plan once per login. Until it loads, or if it fails, nothing is locked. */
export function EntitlementsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [entitlements, setEntitlements] = useState(UNMANAGED_ENTITLEMENTS);
  const [loading, setLoading] = useState(false);
  // True when the last load threw: the plan is unknown (nothing is locked, but nothing should be sold either).
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setEntitlements(normalizeEntitlements(await fetchMyEntitlements()));
      setFailed(false);
    } catch {
      setEntitlements(UNMANAGED_ENTITLEMENTS);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setEntitlements(UNMANAGED_ENTITLEMENTS);
      setLoading(false);
      setFailed(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    load().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, load]);

  const value = useMemo(() => ({
    entitlements,
    loading,
    failed,
    refresh: load,
    can: (feature) => entitlements.isAdmin || hasFeature(entitlements, feature),
    limit: (key) => (entitlements.isAdmin ? null : limitFor(entitlements, key)),
    withinLimit: (key, count) => entitlements.isAdmin || withinLimit(entitlements, key, count),
  }), [entitlements, loading, failed, load]);

  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
}

export function useEntitlements() {
  const ctx = useContext(EntitlementsContext);
  if (!ctx) throw new Error('useEntitlements must be used within EntitlementsProvider');
  return ctx;
}
