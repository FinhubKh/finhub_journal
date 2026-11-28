import { useCallback, useEffect, useState } from 'react';
import {
  fetchEconomicWeek,
  fetchFirstEconomicWeek,
  fetchHighImpactEvents,
  fetchSyncStatus,
} from '../api/markets';
import { upcomingWindow } from '../lib/economicCalendar';
import { useRefreshTick } from './useRefreshTick';

/**
 * Events of one Forex Factory week ('YYYY-MM-DD' Sunday), the first stored week (for the back
 * arrow) and the calendar sync status. Only the latest request may update state, so paging
 * weeks quickly never shows an older week, and a result belonging to another week reads as
 * loading. Everything reloads every 15 minutes and when the tab becomes visible (a refresh
 * keeps the current rows on screen); `retry` reloads at once.
 */
export function useEconomicCalendar(weekStart) {
  const [week, setWeek] = useState({ weekStart: null, events: [], loading: true, error: null });
  const [meta, setMeta] = useState({ firstWeek: null, status: null });
  const [attempt, setAttempt] = useState(0);
  const tick = useRefreshTick();

  useEffect(() => {
    let cancelled = false;
    // A refresh of the same week keeps its rows; a new week shows loading (see the return).
    setWeek((prev) => (prev.weekStart === weekStart ? { ...prev, error: null } : prev));
    fetchEconomicWeek(weekStart)
      .then((events) => {
        if (!cancelled) setWeek({ weekStart, events, loading: false, error: null });
      })
      .catch((e) => {
        if (cancelled) return;
        setWeek((prev) => (
          // A failed background refresh keeps what is on screen.
          prev.weekStart === weekStart && prev.events.length > 0 && !prev.error
            ? prev
            : { weekStart, events: [], loading: false, error: e?.message || 'Could not load the calendar.' }
        ));
      });
    return () => {
      cancelled = true;
    };
  }, [weekStart, attempt, tick]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchFirstEconomicWeek().catch(() => null),
      fetchSyncStatus('economic-calendar').catch(() => null),
    ]).then(([firstWeek, status]) => {
      if (!cancelled) setMeta((prev) => ({ firstWeek: firstWeek ?? prev.firstWeek, status: status ?? prev.status }));
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, tick]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = week.weekStart === weekStart;
  return {
    events: current ? week.events : [],
    loading: !current || week.loading,
    error: current ? week.error : null,
    ...meta,
    retry,
  };
}

/**
 * High-impact events from now to eight days ahead (the Overview card filters them every
 * minute). Reloaded every 15 minutes and when the tab becomes visible, with a fresh window,
 * so a card left open picks up newly synced events. A failure keeps the last list (empty at
 * first: the card then hides itself).
 */
export function useHighImpactEvents() {
  const [events, setEvents] = useState([]);
  const tick = useRefreshTick();

  useEffect(() => {
    let cancelled = false;
    const { from, to } = upcomingWindow(new Date(), 8);
    fetchHighImpactEvents(from, to)
      .then((rows) => {
        if (!cancelled) setEvents(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tick]);

  return events;
}
