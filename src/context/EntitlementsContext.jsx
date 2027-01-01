import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { fetchMyEntitlements } from '../api/entitlements';
import { LOCKED_ENTITLEMENTS, UNMANAGED_ENTITLEMENTS, hasFeature, limitFor, normalizeEntitlements, withinLimit } from '../lib/entitlements';
import { useAuth } from './AuthContext';

const EntitlementsContext = createContext(null);

/** Loads the signed-in user's plan once per login. Until it loads, or if it fails, paid features stay locked. */
export function EntitlementsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [entitlements, setEntitlements] = useState(LOCKED_ENTITLEMENTS);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      setEntitlements(normalizeEntitlements(await fetchMyEntitlements()));
    } catch {
      setEntitlements(LOCKED_ENTITLEMENTS);
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setEntitlements(UNMANAGED_ENTITLEMENTS);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setEntitlements(LOCKED_ENTITLEMENTS);
    setLoading(true);
    load().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, load]);

  const value = useMemo(() => ({
    entitlements,
    loading,
    refresh: load,
    can: (feature) => entitlements.isAdmin || hasFeature(entitlements, feature),
    limit: (key) => (entitlements.isAdmin ? null : limitFor(entitlements, key)),
    withinLimit: (key, count) => entitlements.isAdmin || withinLimit(entitlements, key, count),
  }), [entitlements, loading, load]);

  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
}

export function useEntitlements() {
  const ctx = useContext(EntitlementsContext);
  if (!ctx) throw new Error('useEntitlements must be used within EntitlementsProvider');
  return ctx;
}
