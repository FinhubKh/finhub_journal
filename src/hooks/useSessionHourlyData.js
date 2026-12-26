import { useCallback, useEffect, useState } from 'react';
import { fetchHourlyPairCandles } from '../lib/technicalAnalysis/api';

const memo = new Map(); // symbol -> { at, data }
const TTL_MS = 5 * 60 * 1000;

function readFresh(symbol) {
  const hit = memo.get(symbol);
  if (!hit) return null;
  if (Date.now() - hit.at >= TTL_MS) {
    memo.delete(symbol);
    return null;
  }
  return hit.data;
}

/**
 * Loads up to 3 months of hourly (60m) OHLC bars for any pair.
 * Cancels in-flight requests on pair change and caches results for 5 minutes per tab.
 */
export function useSessionHourlyData(symbol) {
  const key = String(symbol || '').trim().toUpperCase();
  const [state, setState] = useState(() => ({
    key,
    data: key ? readFresh(key) : null,
    error: null,
  }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) {
      setState({ key: '', data: null, error: null });
      return undefined;
    }

    const hit = attempt === 0 ? readFresh(key) : null;
    if (hit) {
      setState({ key, data: hit, error: null });
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setState({ key, data: null, error: null });

    fetchHourlyPairCandles(key, { range: '3mo', signal: controller.signal })
      .then((data) => {
        memo.set(key, { at: Date.now(), data });
        if (active) setState({ key, data, error: null });
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setState({ key, data: null, error: err?.message || `Could not load hourly session data for ${key}` });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [key, attempt]);

  const retry = useCallback(() => {
    if (key) memo.delete(key);
    setAttempt((n) => n + 1);
  }, [key]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: Boolean(key) && (!current || (state.data === null && state.error === null)),
    retry,
  };
}
