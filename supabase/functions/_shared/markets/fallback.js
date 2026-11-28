import { dateInZone } from './dates.js';

/**
 * Macro values from saved calendar events, for the currency × indicator pairs with no current
 * FRED or BIS series (macroSeries.js `kind: 'calendar'`).
 *
 * replace_economic_week fills an event's `actual` from the next release of the same currency
 * and title, so every saved occurrence with a plain-percent actual is one value, dated by its
 * release in the releasing country's own time zone (JPY CPI at 08:30 JST is 23:30 UTC the
 * day before, but was released on the Tokyo date). Values that are not plain percents
 * ("250M", "<0.1%") are ignored.
 */

const PERCENT = /^(-?\d+(?:\.\d+)?)%$/;

/** Where each macro currency's releases are dated. Other currencies use UTC. */
export const RELEASE_ZONES = {
  USD: 'America/New_York',
  EUR: 'Europe/Berlin',
  GBP: 'Europe/London',
  JPY: 'Asia/Tokyo',
  AUD: 'Australia/Sydney',
  CAD: 'America/Toronto',
  CHF: 'Europe/Zurich',
  NZD: 'Pacific/Auckland',
};

/** 'YYYY-MM-DD' of a release instant in its currency's zone; null for a bad timestamp. */
export function releaseDate(startsAt, currency) {
  const at = Date.parse(startsAt);
  if (Number.isNaN(at)) return null;
  return dateInZone(at, RELEASE_ZONES[currency] ?? 'UTC');
}

/** '4.3%' → 4.3; anything else → null. */
export function parsePercent(text) {
  const match = PERCENT.exec(String(text ?? '').trim());
  return match ? Number(match[1]) : null;
}

function rowsForTitle(events, currency, indicator, title) {
  const values = new Map();
  for (const event of events) {
    if (event.currency !== currency || event.title !== title) continue;
    const period = releaseDate(event.starts_at, currency);
    const value = parsePercent(event.actual);
    if (period === null || value === null) continue;
    if (!values.has(period)) values.set(period, value);
  }
  return [...values]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([period, value]) => ({ currency, indicator, period, value, source: `calendar:${title}` }));
}

/**
 * events: saved economic_events rows ({ currency, title, starts_at, actual }).
 * entry: { currency, indicator, titles }. Uses the first title that yields any value.
 */
export function calendarFallbackRows(events, { currency, indicator, titles }) {
  for (const title of titles) {
    const rows = rowsForTitle(events, currency, indicator, title);
    if (rows.length) return rows;
  }
  return [];
}
