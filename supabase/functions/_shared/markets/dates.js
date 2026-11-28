/**
 * Calendar dates in a time zone. Pure ES module (Intl only), shared by the Edge Functions and
 * Vitest; Deno and Node both ship the full IANA zone data.
 */

const formatters = new Map();

/** 'YYYY-MM-DD' of an instant (ms since epoch) in an IANA time zone. */
export function dateInZone(ms, timeZone) {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
