/**
 * Forex Factory weekly feed → the payload of public.replace_economic_week.
 * Pure ES module (no Deno or Node globals) so the Edge Function and Vitest share it.
 *
 * Feed quirks (checked against the live feed on 2026-11-28 and the old market-handler):
 * - Each item is { title, country, date, impact, forecast, previous }. There is no `actual`
 *   and no separate time; `date` is ISO 8601 in US Eastern time ("2026-11-22T16:45:00-05:00",
 *   "-04:00" in summer). `actual` and a CSV/XML-style `time` ("All Day", "Tentative",
 *   "Day 2") are still read when present.
 * - Holidays (impact "Holiday") carry an arbitrary time; they are all-day events.
 * - Values are free text: "0.3%", "250M", "<0.1%", "3.37|1.1" (bond auctions); kept as given.
 */

export const FF_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

const IMPACTS = new Map([
  ['high', 'high'],
  ['medium', 'medium'],
  ['low', 'low'],
  ['holiday', 'holiday'],
  ['non-economic', 'holiday'],
]);

const FEED_DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** 'High' → 'high'. Throws on an impact the table does not accept. */
export function normaliseImpact(raw) {
  const impact = IMPACTS.get(String(raw ?? '').trim().toLowerCase());
  if (!impact) throw new Error(`unknown impact "${raw}"`);
  return impact;
}

/** Actual / forecast / previous as shown; empty or missing becomes null. */
export function feedValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' && typeof raw !== 'number') throw new Error('value is not text');
  const text = String(raw).trim();
  return text === '' ? null : text;
}

/** 'YYYY-MM-DD' of the Sunday on or before a 'YYYY-MM-DD' date. */
export function weekStartOf(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay());
  return day.toISOString().slice(0, 10);
}

/** Feed date → { startsAt: ISO UTC, localDate: the feed's own (US Eastern) calendar date }. */
export function parseFeedDate(raw) {
  const match = FEED_DATE.exec(String(raw ?? '').trim());
  const time = match ? Date.parse(match[0]) : NaN;
  if (!match || Number.isNaN(time)) throw new Error(`bad date "${raw}"`);
  return { startsAt: new Date(time).toISOString(), localDate: `${match[1]}-${match[2]}-${match[3]}` };
}

function parseEvent(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('not an object');
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  if (!title || title.length > 200) throw new Error('missing or overlong title');
  const currency = String(item.country ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`bad currency "${item.country}"`);
  const { startsAt, localDate } = parseFeedDate(item.date);
  const impact = normaliseImpact(item.impact);
  const time = typeof item.time === 'string' ? item.time.trim() : '';
  const tentative = /tentative/i.test(time);
  const allDay = impact === 'holiday' || /all day|^day \d+$/i.test(time);
  const event = {
    currency,
    title,
    starts_at: startsAt,
    all_day: allDay,
    tentative: tentative && !allDay,
    impact,
    actual: feedValue(item.actual),
    forecast: feedValue(item.forecast),
    previous: feedValue(item.previous),
  };
  return { event, weekStart: weekStartOf(localDate) };
}

/**
 * Raw feed JSON → { weekStart, events } for replace_economic_week. Throws (and the sync then
 * changes nothing) when the feed is not a non-empty list, any event is malformed, or the
 * events span more than one Forex Factory week.
 * Ids: `currency|title|starts_at|n`, n counting duplicates of the same key in feed order.
 */
export function parseForexFactoryFeed(raw) {
  if (!Array.isArray(raw)) throw new Error('Feed is not a list of events');
  if (raw.length === 0) throw new Error('Feed has no events');
  const parsed = raw.map((item, i) => {
    try {
      return parseEvent(item);
    } catch (e) {
      throw new Error(`Feed event ${i + 1}: ${e.message}`);
    }
  });
  const weeks = [...new Set(parsed.map((e) => e.weekStart))];
  if (weeks.length !== 1) throw new Error(`Feed spans more than one week (${weeks.sort().join(', ')})`);
  const counts = new Map();
  const events = parsed.map(({ event }) => {
    const key = `${event.currency}|${event.title}|${event.starts_at}`;
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    return { id: `${key}|${n}`, ...event };
  });
  return { weekStart: weeks[0], events };
}
