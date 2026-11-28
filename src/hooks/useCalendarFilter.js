import { useEffect, useState } from 'react';
import { readCalendarFilter, writeCalendarFilter } from '../lib/economicCalendar';

/** localStorage, or null where even reading the property throws. */
function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The News filter ({ currencies, impacts }), remembered in localStorage. The Overview card
 * reads the same currencies. Missing or throwing storage falls back to the defaults.
 */
export function useCalendarFilter() {
  const [filter, setFilter] = useState(() => readCalendarFilter(storage()));

  useEffect(() => {
    writeCalendarFilter(storage(), filter);
  }, [filter]);

  return [filter, setFilter];
}
