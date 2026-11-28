import { dateInZone } from './dates.js';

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
 * - The week is the Sunday-to-Saturday week in US Eastern time. It is taken from each
 *   instant's Eastern date, not from the date as written, so any offset works: a feed written
 *   entirely in UTC ("…Z") lands in the same week (decision: accepted, not rejected).
 *
 * Tolerance: one bad event must not freeze the calendar. Malformed events and events outside
 * the main week (the week holding a strict majority of the valid events) are dropped and
 * reported; the run is rejected only when the feed is empty, has no main week, or more than
 * MAX_BAD_EVENT_SHARE of its events are bad.
 */

export const FF_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

/** More than this share of bad (dropped) events rejects the whole run. */
export const MAX_BAD_EVENT_SHARE = 0.05;

const FEED_ZONE = 'America/New_York';
const LISTED_REASONS = 3;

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

/** Feed date → { startsAt: ISO UTC, localDate: the instant's US Eastern calendar date }. */
export function parseFeedDate(raw) {
  const match = FEED_DATE.exec(String(raw ?? '').trim());
  const time = match ? Date.parse(match[0]) : NaN;
  if (!match || Number.isNaN(time)) throw new Error(`bad date "${raw}"`);
  return { startsAt: new Date(time).toISOString(), localDate: dateInZone(time, FEED_ZONE) };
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
  return { event, localDate, weekStart: weekStartOf(localDate) };
}

/** "event 3: bad date …; event 9: …; and 2 more" (feed positions are 1-based). */
function listReasons(dropped) {
  const listed = dropped.slice(0, LISTED_REASONS).map((d) => `event ${d.index}: ${d.reason}`);
  const more = dropped.length - LISTED_REASONS;
  return more > 0 ? `${listed.join('; ')}; and ${more} more` : listed.join('; ');
}

/** The market_sync_status note of a run that dropped events, or null when none were. */
export function droppedSummary(dropped, total) {
  if (!dropped.length) return null;
  return `Dropped ${dropped.length} of ${total} feed events: ${listReasons(dropped)}`;
}

/** The week holding a strict majority of the parsed events; throws when there is none. */
function mainWeekOf(parsed) {
  const counts = new Map();
  for (const { weekStart } of parsed) counts.set(weekStart, (counts.get(weekStart) ?? 0) + 1);
  const [week, count] = [...counts].sort(([, a], [, b]) => b - a)[0];
  if (count * 2 > parsed.length) return week;
  const spread = [...counts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([w, n]) => `${w}: ${n} events`);
  throw new Error(`Feed has no main week (${spread.join(', ')})`);
}

/**
 * Raw feed JSON → { weekStart, events, dropped, total } for replace_economic_week.
 *   dropped: [{ index (1-based feed position), reason }], malformed or outside the main week.
 *   total:   the number of feed items.
 * Throws (and the sync then changes nothing) when the feed is not a non-empty list, has no
 * valid events or no main week, or more than MAX_BAD_EVENT_SHARE of its events are bad.
 * Ids: `currency|title|starts_at|n`, n counting duplicates of the same key among the kept
 * events in feed order.
 */
export function parseForexFactoryFeed(raw) {
  if (!Array.isArray(raw)) throw new Error('Feed is not a list of events');
  if (raw.length === 0) throw new Error('Feed has no events');
  const dropped = [];
  const parsed = [];
  raw.forEach((item, i) => {
    try {
      parsed.push({ index: i + 1, ...parseEvent(item) });
    } catch (e) {
      dropped.push({ index: i + 1, reason: e.message });
    }
  });
  if (parsed.length === 0) throw new Error(`Feed has no valid events: ${listReasons(dropped)}`);
  const weekStart = mainWeekOf(parsed);
  const kept = parsed.filter((p) => {
    if (p.weekStart === weekStart) return true;
    dropped.push({ index: p.index, reason: `outside the week of ${weekStart} (${p.localDate} Eastern)` });
    return false;
  });
  dropped.sort((a, b) => a.index - b.index);
  if (dropped.length > raw.length * MAX_BAD_EVENT_SHARE) {
    throw new Error(
      `Feed rejected: ${dropped.length} of ${raw.length} events are bad `
      + `(more than ${MAX_BAD_EVENT_SHARE * 100}%): ${listReasons(dropped)}`,
    );
  }
  const counts = new Map();
  const events = kept.map(({ event }) => {
    const key = `${event.currency}|${event.title}|${event.starts_at}`;
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    return { id: `${key}|${n}`, ...event };
  });
  return { weekStart, events, dropped, total: raw.length };
}
