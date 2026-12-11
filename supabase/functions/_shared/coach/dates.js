/** Date helpers on ISO calendar dates (YYYY-MM-DD), the unit trades.date uses. */
import { dateInZone } from '../markets/dates.js';

export const DEFAULT_TIMEZONE = 'Asia/Phnom_Penh';

export function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Today's calendar date in an IANA timezone; an empty or unknown zone means Asia/Phnom_Penh. */
export function localToday(timeZone, now = new Date()) {
  try {
    return dateInZone(now.getTime(), timeZone || DEFAULT_TIMEZONE);
  } catch {
    return dateInZone(now.getTime(), DEFAULT_TIMEZONE);
  }
}
