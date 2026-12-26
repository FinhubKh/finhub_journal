import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchMyEntitlements } from '../api/entitlements';
import {
  UNMANAGED_ENTITLEMENTS, entitlementsLoading, hasFeature, limitFor, normalizeEntitlements, withinLimit,
} from '../lib/entitlements';
import { useAuth } from './AuthContext';

const EntitlementsContext = createContext(null);

/** Loads the signed-in user's plan once per login. Until it loads, or if it fails, nothing is locked. */
export function EntitlementsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [entitlements, setEntitlements] = useState(UNMANAGED_ENTITLEMENTS);
  // The user whose load last finished: until it is this user, the plan is loading (from the very first render).
  const [loadedFor, setLoadedFor] = useState(null);
  const [refreshing, setRefreshing] = useState(0);
  // True when the last load threw: the plan is unknown (nothing is locked, but nothing should be sold either).
  const [failed, setFailed] = useState(false);
  // Each load (and each sign-in change) takes a new generation; only the latest may write, so a load that
  // finishes after sign-out or a user switch never shows the old user's plan.
  const generation = useRef(0);
  const userRef = useRef(userId);

  const load = useCallback(async (forUser) => {
    const gen = ++generation.current;
    let next = UNMANAGED_ENTITLEMENTS;
    let threw = false;
    try {
      next = normalizeEntitlements(await fetchMyEntitlements());
    } catch {
      threw = true;
    }
    if (gen !== generation.current || userRef.current !== forUser) return;
    setEntitlements(next);
    setFailed(threw);
    setLoadedFor(forUser);
  }, []);

  useEffect(() => {
    userRef.current = userId;
    if (!userId) {
      generation.current += 1;
      setEntitlements(UNMANAGED_ENTITLEMENTS);
      setFailed(false);
      setLoadedFor(null);
      return;
    }
    load(userId);
  }, [userId, load]);

  const refresh = useCallback(async () => {
    const forUser = userRef.current;
    if (!forUser) return;
    setRefreshing((n) => n + 1);
    try {
      await load(forUser);
    } finally {
      setRefreshing((n) => n - 1);
    }
  }, [load]);

  const loading = entitlementsLoading({ userId, loadedFor, refreshing });

  const value = useMemo(() => ({
    entitlements,
    loading,
    failed,
    refresh,
    can: (feature) => entitlements.isAdmin || hasFeature(entitlements, feature),
    limit: (key) => (entitlements.isAdmin ? null : limitFor(entitlements, key)),
    withinLimit: (key, count) => entitlements.isAdmin || withinLimit(entitlements, key, count),
  }), [entitlements, loading, failed, refresh]);

  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
}

export function useEntitlements() {
  const ctx = useContext(EntitlementsContext);
  if (!ctx) throw new Error('useEntitlements must be used within EntitlementsProvider');
  return ctx;
}
