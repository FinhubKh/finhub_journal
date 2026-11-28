/**
 * Macro values from saved calendar events, for the currency × indicator pairs with no current
 * FRED or BIS series (macroSeries.js `kind: 'calendar'`).
 *
 * replace_economic_week fills an event's `actual` from the next release of the same currency
 * and title, so every saved occurrence with a plain-percent actual is one value, dated by its
 * release (UTC date). Values that are not plain percents ("250M", "<0.1%") are ignored.
 */

const PERCENT = /^(-?\d+(?:\.\d+)?)%$/;

/** '4.3%' → 4.3; anything else → null. */
export function parsePercent(text) {
  const match = PERCENT.exec(String(text ?? '').trim());
  return match ? Number(match[1]) : null;
}

function rowsForTitle(events, currency, indicator, title) {
  const values = new Map();
  for (const event of events) {
    if (event.currency !== currency || event.title !== title) continue;
    const at = Date.parse(event.starts_at);
    const value = parsePercent(event.actual);
    if (Number.isNaN(at) || value === null) continue;
    const period = new Date(at).toISOString().slice(0, 10);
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
