import { useCallback, useEffect, useState } from 'react';
import {
  fetchEconomicWeek,
  fetchFirstEconomicWeek,
  fetchHighImpactEvents,
  fetchSyncStatus,
} from '../api/markets';
import { upcomingWindow } from '../lib/economicCalendar';

/**
 * Events of one Forex Factory week ('YYYY-MM-DD' Sunday), the first stored week (for the back
 * arrow) and the calendar sync status. Only the latest request may update state, so paging
 * weeks quickly never shows an older week. `retry` reloads everything.
 */
export function useEconomicCalendar(weekStart) {
  const [week, setWeek] = useState({ events: [], loading: true, error: null });
  const [meta, setMeta] = useState({ firstWeek: null, status: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setWeek((prev) => ({ ...prev, loading: true, error: null }));
    fetchEconomicWeek(weekStart)
      .then((events) => {
        if (!cancelled) setWeek({ events, loading: false, error: null });
      })
      .catch((e) => {
        if (!cancelled) setWeek({ events: [], loading: false, error: e?.message || 'Could not load the calendar.' });
      });
    return () => {
      cancelled = true;
    };
  }, [weekStart, attempt]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchFirstEconomicWeek().catch(() => null),
      fetchSyncStatus('economic-calendar').catch(() => null),
    ]).then(([firstWeek, status]) => {
      if (!cancelled) setMeta({ firstWeek, status });
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...week, ...meta, retry };
}

/**
 * High-impact events from now to eight days ahead, loaded once (the Overview card filters
 * them every minute). Failures give an empty list: the card then hides itself.
 */
export function useHighImpactEvents() {
  const [events, setEvents] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const { from, to } = upcomingWindow(new Date(), 8);
    fetchHighImpactEvents(from, to)
      .then((rows) => {
        if (!cancelled) setEvents(rows);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return events;
}
