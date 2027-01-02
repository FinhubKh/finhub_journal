/**
 * Economic calendar view logic (v2 News page and the Overview card). Pure; times are shown in
 * the viewer's time zone, weeks are Forex Factory weeks (Sunday–Saturday, US Eastern).
 * Events are economic_events rows (src/api/markets.js).
 */

import { compareReleaseValues } from '../../supabase/functions/_shared/markets/consensus.js';

export const CALENDAR_IMPACTS = [
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
  { id: 'holiday', label: 'Holiday' },
];

/** Currencies offered in the filter (the Forex Factory set). Others show under "All". */
export const CALENDAR_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'CNY'];

/** Country / region for each calendar currency. EUR uses the Eurozone. */
export const CALENDAR_COUNTRIES = Object.freeze({
  USD: Object.freeze({ iso: 'US', name: 'United States' }),
  EUR: Object.freeze({ iso: 'EU', name: 'Eurozone' }),
  GBP: Object.freeze({ iso: 'GB', name: 'United Kingdom' }),
  JPY: Object.freeze({ iso: 'JP', name: 'Japan' }),
  AUD: Object.freeze({ iso: 'AU', name: 'Australia' }),
  CAD: Object.freeze({ iso: 'CA', name: 'Canada' }),
  CHF: Object.freeze({ iso: 'CH', name: 'Switzerland' }),
  NZD: Object.freeze({ iso: 'NZ', name: 'New Zealand' }),
  CNY: Object.freeze({ iso: 'CN', name: 'China' }),
});

function flagFromIso(iso) {
  const code = String(iso || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((ch) => 0x1F1E6 - 65 + ch.charCodeAt(0)));
}

/** Country name, ISO code and flag emoji for a calendar currency, or null when unknown. */
export function calendarCountry(currency) {
  const row = CALENDAR_COUNTRIES[String(currency || '').toUpperCase()];
  if (!row) return null;
  return { ...row, flag: flagFromIso(row.iso), currency: String(currency).toUpperCase() };
}

export const FF_TIME_ZONE = 'America/New_York';
export const STALE_AFTER_MS = 60 * 60 * 1000;
export const CALENDAR_FILTER_KEY = 'finhub:v2:calendar-filter';
export const CALENDAR_DAY_SCOPES = [
  { id: 'all', label: 'All days' },
  { id: 'today', label: 'Today only' },
];

export const DEFAULT_CALENDAR_FILTER = Object.freeze({
  currencies: [],
  impacts: CALENDAR_IMPACTS.map((i) => i.id),
  day: 'all',
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function impactLabel(impact) {
  return CALENDAR_IMPACTS.find((i) => i.id === impact)?.label ?? String(impact ?? '');
}

// Bullish and bearish are shown with equal weight (same outline, different glyph and words);
// `directional` is false for neutral, which is shown in grey.
const BIAS_META = Object.freeze({
  bullish: Object.freeze({ label: 'Bullish', symbol: '↑', directional: true }),
  bearish: Object.freeze({ label: 'Bearish', symbol: '↓', directional: true }),
  neutral: Object.freeze({ label: 'Neutral', symbol: '•', directional: false }),
});

/** Label, glyph and `directional` for an AI forecast's currency bias ('bullish' | 'bearish' | 'neutral'). */
export function predictionBiasInfo(bias) {
  return BIAS_META[bias] ?? BIAS_META.neutral;
}

/** "USD bullish" / "EUR bearish" / "JPY neutral" (unknown biases read as neutral). */
export function predictionBiasText(currency, bias) {
  const { label } = predictionBiasInfo(bias);
  return currency ? `${currency} ${label.toLowerCase()}` : label;
}

// Currencies in the US dollar index. Strength in them tends to weaken USD, which supports gold.
const USD_COUNTER_CURRENCIES = new Set(['EUR', 'JPY', 'GBP', 'CAD', 'CHF']);
const OPPOSITE_BIAS = Object.freeze({ bullish: 'bearish', bearish: 'bullish' });

/**
 * Expected XAU/USD direction implied by an AI forecast's currency bias, or null without a
 * prediction. USD strength weighs on gold; strength in the dollar-index currencies supports it.
 * Other currencies have too weak a link to gold, so they read as neutral.
 */
export function predictionGoldDirection(event) {
  if (!nonBlank(event?.prediction)) return null;
  const currency = String(event.currency || '').toUpperCase();
  const bias = event.prediction_bias;
  const result = (direction, reason) => ({ direction, ...BIAS_META[direction], reason });
  if (!OPPOSITE_BIAS[bias]) return result('neutral', 'No clear push for gold from this forecast.');
  const call = predictionBiasText(currency, bias);
  if (currency === 'USD') {
    return result(OPPOSITE_BIAS[bias], `${call}. Gold usually moves opposite to the US dollar.`);
  }
  if (USD_COUNTER_CURRENCIES.has(currency)) {
    const usd = bias === 'bullish' ? 'weaker' : 'stronger';
    return result(bias, `${call} tends to mean a ${usd} US dollar, and gold usually moves opposite to it.`);
  }
  return result('neutral', `${call} has little direct effect on gold.`);
}

const CONFIDENCE_LABELS = Object.freeze({ high: 'High', medium: 'Medium', low: 'Low' });

/** Human-readable confidence label for a Finhub Intelligent calendar prediction. */
export function predictionConfidenceLabel(confidence) {
  return CONFIDENCE_LABELS[confidence] ?? '';
}

const nonBlank = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** The consensus a prediction was made from: prediction_forecast, else the current forecast. */
function consensusOf(event) {
  return nonBlank(event?.prediction_forecast) ?? nonBlank(event?.forecast);
}

/**
 * 'above' | 'in_line' | 'below' | null: the AI forecast against the consensus it was made from.
 * The predict job stores an in-line call as the forecast itself and an above/below call as the
 * expected number (calendarPredict.js sanitizePrediction), so comparing the two recovers the
 * call. null when there is no prediction or forecast, or they are not comparable numbers.
 */
export function predictionVsConsensus(event) {
  const prediction = nonBlank(event?.prediction);
  const consensus = consensusOf(event);
  if (!prediction || !consensus) return null;
  return compareReleaseValues(prediction, consensus);
}

const VS_META = Object.freeze({
  above: Object.freeze({ symbol: '↑', label: 'Above consensus', word: 'above' }),
  below: Object.freeze({ symbol: '↓', label: 'Below consensus', word: 'below' }),
});

/**
 * Score one released event against its Finhub Intelligent call.
 * Hit when the actual lands on the same side of consensus as the prediction
 * (above / in_line / below). Null when the row cannot be scored.
 */
export function scorePredictionOutcome(event) {
  const prediction = nonBlank(event?.prediction);
  const actual = nonBlank(event?.actual);
  const consensus = consensusOf(event);
  if (!prediction || !actual || !consensus) return null;
  const predictedVs = compareReleaseValues(prediction, consensus);
  const actualVs = compareReleaseValues(actual, consensus);
  if (!predictedVs || !actualVs) return null;
  return {
    hit: predictedVs === actualVs,
    predictedVs,
    actualVs,
    impact: event.impact || null,
    currency: event.currency || null,
  };
}

/** Aggregate scored outcomes: hit rate overall and for high-impact only. */
export function summarizePredictionScorecard(events) {
  const scored = [];
  for (const event of events || []) {
    const outcome = scorePredictionOutcome(event);
    if (outcome) scored.push(outcome);
  }
  const hits = scored.filter((s) => s.hit).length;
  const high = scored.filter((s) => s.impact === 'high');
  const highHits = high.filter((s) => s.hit).length;
  return {
    scored: scored.length,
    hits,
    miss: scored.length - hits,
    hitRate: scored.length ? hits / scored.length : null,
    highScored: high.length,
    highHits,
    highHitRate: high.length ? highHits / high.length : null,
  };
}

/**
 * How to show an AI forecast against consensus, or null without a prediction:
 * - in line: no repeated number; `symbol` '≈' + `compact` 'consensus', `text` "In line with consensus";
 * - above / below: `value` the AI number, `symbol` ↑ / ↓, `text` "0.3% above consensus";
 * - not comparable: the prediction as it is, no symbol.
 * `aria` is the full sentence for screen readers ("AI expects 0.3%, above the 0.2% consensus").
 */
export function predictionConsensusDisplay(event) {
  const prediction = nonBlank(event?.prediction);
  if (!prediction) return null;
  const consensus = consensusOf(event);
  const vs = predictionVsConsensus(event);
  if (vs === 'in_line') {
    return {
      vs,
      value: null,
      symbol: '≈',
      compact: 'consensus',
      label: 'In line with consensus',
      text: 'In line with consensus',
      consensus,
      aria: `AI expects a release in line with the ${consensus} consensus`,
    };
  }
  if (vs) {
    const { symbol, label, word } = VS_META[vs];
    return {
      vs,
      value: prediction,
      symbol,
      compact: prediction,
      label,
      text: `${prediction} ${word} consensus`,
      consensus,
      aria: `AI expects ${prediction}, ${word} the ${consensus} consensus`,
    };
  }
  return {
    vs: null,
    value: prediction,
    symbol: '',
    compact: prediction,
    label: null,
    text: prediction,
    consensus,
    aria: consensus ? `AI expects ${prediction} (consensus ${consensus})` : `AI expects ${prediction}`,
  };
}

const ymdParts = (ymd) => ymd.split('-').map(Number);

/** The viewer's IANA time zone ('UTC' when the runtime cannot tell). */
export function viewerTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** 'YYYY-MM-DD' of `date` in `timeZone`. */
export function ymdInZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(ymd, days) {
  const [y, m, d] = ymdParts(ymd);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function weekdayOf(ymd) {
  const [y, m, d] = ymdParts(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The Forex Factory week ('YYYY-MM-DD' Sunday, US Eastern) that contains `date`. */
export function weekStartFor(date) {
  const ymd = ymdInZone(date, FF_TIME_ZONE);
  return addDays(ymd, -weekdayOf(ymd));
}

export function shiftWeek(weekStart, weeks) {
  return addDays(weekStart, weeks * 7);
}

/** "22–28 Nov", "29 Nov – 5 Dec"; the year is added when the week is not in `now`'s year. */
export function weekLabel(weekStart, now = new Date()) {
  const end = addDays(weekStart, 6);
  const [y1, m1, d1] = ymdParts(weekStart);
  const [y2, m2, d2] = ymdParts(end);
  if (y1 !== y2) return `${d1} ${MONTHS[m1 - 1]} ${y1} – ${d2} ${MONTHS[m2 - 1]} ${y2}`;
  const year = y2 === now.getFullYear() ? '' : ` ${y2}`;
  if (m1 !== m2) return `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}${year}`;
  return `${d1}–${d2} ${MONTHS[m1 - 1]}${year}`;
}

/** The back arrow stops at the first stored week; forward stops at the current week. */
export function canGoBack(weekStart, firstWeek) {
  return Boolean(firstWeek) && weekStart > firstWeek;
}

export function canGoForward(weekStart, currentWeek) {
  return weekStart < currentWeek;
}

/** All-day and tentative events have no exact time. */
export function isTimed(event) {
  return !event.all_day && !event.tentative;
}

/**
 * Day key ('YYYY-MM-DD') of an event in the viewer's zone. All-day events keep their UTC date:
 * the feed gives them an arbitrary time that would push them onto a neighbouring day.
 */
export function eventDayKey(event, timeZone) {
  const at = new Date(event.starts_at);
  return event.all_day ? at.toISOString().slice(0, 10) : ymdInZone(at, timeZone);
}

/** "Monday 23 Nov". */
export function dayLabel(ymd) {
  const [, m, d] = ymdParts(ymd);
  return `${WEEKDAYS[weekdayOf(ymd)]} ${d} ${MONTHS[m - 1]}`;
}

function compareEvents(a, b) {
  const untimed = Number(isTimed(a)) - Number(isTimed(b));
  if (untimed) return untimed;
  const time = Date.parse(a.starts_at) - Date.parse(b.starts_at);
  if (time) return time;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** [{ key, label, events }] by local day, days ascending; all-day / tentative first in a day. */
export function groupEventsByDay(events, timeZone) {
  const days = new Map();
  for (const event of events) {
    const key = eventDayKey(event, timeZone);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(event);
  }
  return [...days.keys()].sort().map((key) => ({
    key,
    label: dayLabel(key),
    events: days.get(key).sort(compareEvents),
  }));
}

/** currencies: [] means all. `day: 'today'` keeps only events on the viewer's local calendar day. */
export function filterEvents(events, { currencies, impacts, day = 'all' }, { now = null, timeZone = null } = {}) {
  const cur = new Set(currencies);
  const imp = new Set(impacts);
  const todayKey = day === 'today' && now && timeZone ? ymdInZone(now, timeZone) : null;
  return events.filter((e) => {
    if (cur.size > 0 && !cur.has(e.currency)) return false;
    if (!imp.has(e.impact)) return false;
    if (todayKey && eventDayKey(e, timeZone) !== todayKey) return false;
    return true;
  });
}

const byStart = (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || (a.id < b.id ? -1 : 1);

/** The first timed event after `now` (a Date), or null. */
export function nextUpcomingEvent(events, now) {
  const t = now.getTime();
  return events.filter((e) => isTimed(e) && Date.parse(e.starts_at) > t).sort(byStart)[0] ?? null;
}

/** The query window for the Overview card: now to now + `days`. */
export function upcomingWindow(now, days = 7) {
  return { from: now.toISOString(), to: new Date(now.getTime() + days * DAY).toISOString() };
}

/** The next `limit` timed high-impact events within `days` of now, in the given currencies. */
export function upcomingHighImpact(events, now, { currencies = [], limit = 3, days = 7 } = {}) {
  const t = now.getTime();
  const cur = new Set(currencies);
  return events
    .filter((e) => {
      const at = Date.parse(e.starts_at);
      return e.impact === 'high' && isTimed(e) && at > t && at <= t + days * DAY
        && (cur.size === 0 || cur.has(e.currency));
    })
    .sort(byStart)
    .slice(0, limit);
}

/** "in 2 d 3 h", "in 3 h 12 min", "in 12 min", "in under a minute", "now". */
export function countdownText(startsAt, now) {
  const ms = Date.parse(startsAt) - now.getTime();
  if (Number.isNaN(ms)) return '';
  if (ms <= 0) return 'now';
  if (ms < MINUTE) return 'in under a minute';
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  const m = Math.floor((ms % HOUR) / MINUTE);
  if (d > 0) return `in ${d} d ${h} h`;
  if (h > 0) return `in ${h} h ${m} min`;
  return `in ${m} min`;
}

/** "14:30" in the viewer's zone, or "All day" / "Tentative". */
export function formatEventTime(event, timeZone) {
  if (event.all_day) return 'All day';
  if (event.tentative) return 'Tentative';
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(event.starts_at));
}

/** "Tue 24 Nov, 19:30" in the viewer's zone. */
export function formatEventWhen(event, timeZone) {
  const key = eventDayKey(event, timeZone);
  const [, m, d] = ymdParts(key);
  return `${WEEKDAYS[weekdayOf(key)].slice(0, 3)} ${d} ${MONTHS[m - 1]}, ${formatEventTime(event, timeZone)}`;
}

/** "GMT+7" for the header ("Times in GMT+7"); the zone name when the runtime has no offset names. */
export function zoneLabel(timeZone, date = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName');
    return part?.value || timeZone;
  } catch {
    return timeZone;
  }
}

/** "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso, now) {
  const ms = Math.max(0, now.getTime() - Date.parse(iso));
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / MINUTE))} min ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h ago`;
  return `${Math.floor(ms / DAY)} d ago`;
}

/** True when the last successful sync is older than `maxAgeMs`. No status yet is not stale. */
export function isStale(lastSuccessAt, now, maxAgeMs = STALE_AFTER_MS) {
  const at = Date.parse(lastSuccessAt ?? '');
  return !Number.isNaN(at) && now.getTime() - at > maxAgeMs;
}

/** "Last updated 3 h ago" when the sync status is stale, else null. */
export function staleNote(status, now) {
  return isStale(status?.last_success_at, now) ? `Last updated ${timeAgo(status.last_success_at, now)}` : null;
}

/** Trigger text of the currency dropdown. */
export function currencyFilterLabel(currencies) {
  if (!currencies.length) return 'All currencies';
  if (currencies.length <= 3) return currencies.join(', ');
  return `${currencies.length} currencies`;
}

export function impactFilterLabel(impacts) {
  const all = CALENDAR_IMPACTS.length;
  if (impacts.length === 0) return 'No impacts';
  if (impacts.length === all) return 'All impacts';
  if (impacts.length <= 2) return impacts.map(impactLabel).join(', ');
  return `${impacts.length} impacts`;
}

export function dayFilterLabel(day) {
  return CALENDAR_DAY_SCOPES.find((s) => s.id === day)?.label ?? 'All days';
}

/** Adds or removes `value`, keeping the order of `order`. */
export function toggleInOrder(list, value, order) {
  const next = new Set(list);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return order.filter((v) => next.has(v));
}

/** Only known values survive; anything unusable falls back to the default. */
export function sanitiseCalendarFilter(raw) {
  const pick = (list, allowed) => (Array.isArray(list) ? allowed.filter((v) => list.includes(v)) : null);
  const currencies = pick(raw?.currencies, CALENDAR_CURRENCIES);
  const impacts = pick(raw?.impacts, CALENDAR_IMPACTS.map((i) => i.id));
  const day = CALENDAR_DAY_SCOPES.some((s) => s.id === raw?.day) ? raw.day : DEFAULT_CALENDAR_FILTER.day;
  return {
    currencies: currencies ?? [...DEFAULT_CALENDAR_FILTER.currencies],
    impacts: impacts ?? [...DEFAULT_CALENDAR_FILTER.impacts],
    day,
  };
}

/** Storage may be missing or throw (private mode): defaults then. */
export function readCalendarFilter(storage) {
  try {
    const raw = storage?.getItem(CALENDAR_FILTER_KEY);
    return sanitiseCalendarFilter(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitiseCalendarFilter(null);
  }
}

export function writeCalendarFilter(storage, filter) {
  try {
    storage?.setItem(CALENDAR_FILTER_KEY, JSON.stringify(sanitiseCalendarFilter(filter)));
  } catch {
    /* storage unavailable: the filter just won't persist */
  }
}
