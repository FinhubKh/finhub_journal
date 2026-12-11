/** Date helpers on ISO calendar dates (YYYY-MM-DD), the unit trades.date uses. */
import { dateInZone } from '../markets/dates.js';

export const DEFAULT_TIMEZONE = 'Asia/Phnom_Penh';

export function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** How far back a previous debrief's focus still counts: its period_end must be this many days before the new period starts. */
export const FOCUS_MAX_AGE_DAYS = { daily: 7, weekly: 14 };

/**
 * The earliest period_end a previous ready debrief may have for its `focus_next` to be carried into the
 * new one: 7 days before a daily period starts, 14 before a weekly one. Used as `.gte('period_end', cutoff)`.
 */
export function focusCutoff(kind, periodStart) {
  return addDaysIso(periodStart, -(kind === 'weekly' ? FOCUS_MAX_AGE_DAYS.weekly : FOCUS_MAX_AGE_DAYS.daily));
}

/** Today's calendar date in an IANA timezone; an empty or unknown zone means Asia/Phnom_Penh. */
export function localToday(timeZone, now = new Date()) {
  try {
    return dateInZone(now.getTime(), timeZone || DEFAULT_TIMEZONE);
  } catch {
    return dateInZone(now.getTime(), DEFAULT_TIMEZONE);
  }
}
