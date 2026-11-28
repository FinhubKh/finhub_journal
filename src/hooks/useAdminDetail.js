import { useEffect, useState } from 'react';
import { adminGetAccountDetail, adminGetUserDetail } from '../api/admin';
import { DETAIL_COPY, accountDetailView, userDetailView } from '../lib/adminView';

const EMPTY = { loading: true, error: null, data: null };

/**
 * Loads one detail while `id` is set; only the latest id's response is kept. State that belongs
 * to another id reads as loading, so a detail that stays mounted never shows the previous record.
 */
function useDetail(id, load, fallback) {
  const [state, setState] = useState({ id: null, ...EMPTY });

  useEffect(() => {
    if (!id) {
      // Coming back to the same id later must not paint its old record before the reload.
      setState((s) => (s.id === null ? s : { id: null, ...EMPTY }));
      return undefined;
    }
    let cancelled = false;
    setState({ id, ...EMPTY });
    load(id)
      .then((data) => {
        if (!cancelled) setState({ id, loading: false, error: null, data });
      })
      .catch((e) => {
        if (!cancelled) setState({ id, loading: false, error: e?.message || fallback, data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return state.id === id ? state : EMPTY;
}

/** One user's profile, totals, accounts and teams (`view` is userDetailView). */
export function useAdminUserDetail(userId) {
  const { loading, error, data } = useDetail(userId, adminGetUserDetail, DETAIL_COPY.userError);
  return { loading, error, view: userDetailView(data) };
}

/** One trading account's settings, performance, SIAC status and trades (`view` is accountDetailView). */
export function useAdminAccountDetail(accountId) {
  const { loading, error, data } = useDetail(accountId, adminGetAccountDetail, DETAIL_COPY.accountError);
  return { loading, error, view: accountDetailView(data) };
}
