import { useCallback, useEffect, useState } from 'react';
import { fetchPositioning } from '../lib/positioning/api';

const memo = new Map(); // `${kind}:${market}` -> { at, data }; this tab only
const TTL_MS = 10 * 60 * 1000;

/** One positioning dataset for a market. `retry` reloads; a stale response never overwrites a newer one. */
export function usePositioningData(kind, market) {
  const key = `${kind}:${market}`;
  const fresh = () => {
    const hit = memo.get(key);
    return hit && Date.now() - hit.at < TTL_MS ? hit.data : null;
  };
  const [state, setState] = useState(() => ({ key, data: fresh(), error: null }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const hit = attempt === 0 ? fresh() : null;
    if (hit) {
      setState({ key, data: hit, error: null });
      return undefined;
    }
    setState({ key, data: null, error: null });
    fetchPositioning(kind, market)
      .then((data) => {
        memo.set(key, { at: Date.now(), data });
        if (!cancelled) setState({ key, data, error: null });
      })
      .catch((e) => {
        if (!cancelled) setState({ key, data: null, error: e?.message || 'Could not load the data' });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: !current || (state.data === null && state.error === null),
    retry,
  };
}
