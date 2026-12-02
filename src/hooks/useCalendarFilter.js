import { useCallback, useEffect, useState } from 'react';
import { readCalendarFilter, sanitiseCalendarFilter, writeCalendarFilter } from '../lib/economicCalendar';

/** localStorage, or null where even reading the property throws. */
function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The News filter ({ currencies, impacts, day }), remembered in localStorage. The Overview card
 * reads the same currencies. Missing or throwing storage falls back to the defaults.
 */
export function useCalendarFilter() {
  const [filter, setRaw] = useState(() => readCalendarFilter(storage()));

  useEffect(() => {
    writeCalendarFilter(storage(), filter);
  }, [filter]);

  // Every update goes through the same cleaning as a stored value (known currencies and
  // impacts only, fixed order), whether it is a value or an updater function.
  const setFilter = useCallback((next) => {
    setRaw((prev) => sanitiseCalendarFilter(typeof next === 'function' ? next(prev) : next));
  }, []);

  return [filter, setFilter];
}
