import { useCallback, useEffect, useState } from 'react';
import { fetchMacroIndicators, fetchSyncStatus } from '../api/markets';

/** Every macro_indicators row and the macro sync status. `retry` reloads; stale loads are ignored. */
export function useMacroIndicators() {
  const [state, setState] = useState({ rows: [], status: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    Promise.all([fetchMacroIndicators(), fetchSyncStatus('macro').catch(() => null)])
      .then(([rows, status]) => {
        if (!cancelled) setState({ rows, status, loading: false, error: null });
      })
      .catch((e) => {
        if (!cancelled) {
          setState({ rows: [], status: null, loading: false, error: e?.message || 'Could not load the indicators.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
