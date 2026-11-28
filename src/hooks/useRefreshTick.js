import { useEffect, useState } from 'react';

/** How often market data is reloaded while a page stays open: the calendar sync cadence. */
export const MARKET_REFRESH_MS = 15 * 60 * 1000;

/**
 * A counter that goes up every `intervalMs` and whenever the tab becomes visible again, so
 * data loaded once on mount (events, sync status) follows the 15-minute sync while a page
 * stays open. Use it as an effect dependency.
 */
export function useRefreshTick(intervalMs = MARKET_REFRESH_MS) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    const id = setInterval(bump, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') bump();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);

  return tick;
}
