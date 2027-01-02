import { describe, expect, it } from 'vitest';
import {
  CALENDAR_CURRENCIES,
  CALENDAR_FILTER_KEY,
  calendarCountry,
  addDays,
  canGoBack,
  canGoForward,
  countdownText,
  currencyFilterLabel,
  dayLabel,
  eventDayKey,
  filterEvents,
  formatEventTime,
  formatEventWhen,
  groupEventsByDay,
  impactLabel,
  isStale,
  nextUpcomingEvent,
  predictionBiasInfo,
  predictionBiasText,
  predictionConfidenceLabel,
  predictionConsensusDisplay,
  predictionGoldDirection,
  predictionVsConsensus,
  scorePredictionOutcome,
  summarizePredictionScorecard,
  readCalendarFilter,
  sanitiseCalendarFilter,
  shiftWeek,
  staleNote,
  timeAgo,
  toggleInOrder,
  upcomingHighImpact,
  upcomingWindow,
  viewerTimeZone,
  weekLabel,
  weekStartFor,
  writeCalendarFilter,
  ymdInZone,
  zoneLabel,
} from './economicCalendar.js';

const PP = 'Asia/Phnom_Penh'; // UTC+7, no DST
const NY = 'America/New_York';

let seq = 0;
function ev(startsAt, fields = {}) {
  seq += 1;
  return {
    id: `USD|Event ${seq}|${startsAt}|0`,
    currency: 'USD',
    title: `Event ${seq}`,
    starts_at: startsAt,
    all_day: false,
    tentative: false,
    impact: 'low',
    actual: null,
    forecast: null,
    previous: null,
    week_start: '2026-11-22',
    ...fields,
  };
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

const throwingStorage = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
};

describe('calendarCountry', () => {
  it('maps each calendar currency to its country flag', () => {
    expect(calendarCountry('USD')).toMatchObject({ iso: 'US', name: 'United States', flag: '🇺🇸' });
    expect(calendarCountry('eur')).toMatchObject({ iso: 'EU', name: 'Eurozone', flag: '🇪🇺' });
    expect(calendarCountry('JPY')?.flag).toBe('🇯🇵');
    expect(calendarCountry('XYZ')).toBeNull();
    expect(calendarCountry('')).toBeNull();
  });
});

describe('weeks', () => {
  it('finds the Forex Factory week in US Eastern time', () => {
    expect(weekStartFor(new Date('2026-11-28T12:00:00Z'))).toBe('2026-11-22');
    // Sunday 02:00 UTC is still Saturday evening in New York.
    expect(weekStartFor(new Date('2026-11-29T02:00:00Z'))).toBe('2026-11-22');
    expect(weekStartFor(new Date('2026-11-29T06:00:00Z'))).toBe('2026-11-29');
  });

  it('moves by whole weeks and days', () => {
    expect(shiftWeek('2026-11-22', -1)).toBe('2026-11-15');
    expect(shiftWeek('2026-12-27', 1)).toBe('2027-01-03');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('labels the range, with the year only when needed', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    expect(weekLabel('2026-11-22', now)).toBe('22–28 Nov');
    expect(weekLabel('2026-11-29', now)).toBe('29 Nov – 5 Dec');
    expect(weekLabel('2026-12-27', now)).toBe('27 Dec 2026 – 2 Jan 2027');
    expect(weekLabel('2025-11-23', now)).toBe('23–29 Nov 2025');
  });

  it('stops at the first stored week and at the current week', () => {
    expect(canGoBack('2026-11-22', '2026-11-15')).toBe(true);
    expect(canGoBack('2026-11-15', '2026-11-15')).toBe(false);
    expect(canGoBack('2026-11-22', null)).toBe(false);
    expect(canGoForward('2026-11-15', '2026-11-22')).toBe(true);
    expect(canGoForward('2026-11-22', '2026-11-22')).toBe(false);
  });

  it('formats dates in a zone', () => {
    expect(ymdInZone(new Date('2026-11-22T21:45:00Z'), PP)).toBe('2026-11-23');
    expect(ymdInZone(new Date('2026-11-22T21:45:00Z'), NY)).toBe('2026-11-22');
    expect(dayLabel('2026-11-23')).toBe('Monday 23 Nov');
  });
});

describe('grouping by day', () => {
  it('groups by the viewer day and sorts untimed events first', () => {
    const late = ev('2026-11-24T19:30:00Z');
    const early = ev('2026-11-24T01:00:00Z');
    const tentative = ev('2026-11-24T12:00:00Z', { tentative: true });
    const holiday = ev('2026-11-23T00:00:00Z', { all_day: true, impact: 'holiday' });
    const days = groupEventsByDay([late, early, tentative, holiday], PP);
    expect(days.map((d) => [d.key, d.label, d.events.map((e) => e.id)])).toEqual([
      ['2026-11-23', 'Monday 23 Nov', [holiday.id]],
      ['2026-11-24', 'Tuesday 24 Nov', [tentative.id, early.id]],
      ['2026-11-25', 'Wednesday 25 Nov', [late.id]],
    ]);
  });

  it('keeps all-day events on their UTC date in every zone', () => {
    const holiday = ev('2026-11-23T00:00:00Z', { all_day: true });
    expect(eventDayKey(holiday, NY)).toBe('2026-11-23');
    expect(eventDayKey(holiday, PP)).toBe('2026-11-23');
    expect(eventDayKey(ev('2026-11-23T00:00:00Z'), NY)).toBe('2026-11-22');
  });
});

describe('filters', () => {
  const usdHigh = ev('2026-11-25T13:30:00Z', { impact: 'high' });
  const audHigh = ev('2026-11-25T00:30:00Z', { impact: 'high', currency: 'AUD' });
  const eurLow = ev('2026-11-24T09:00:00Z', { currency: 'EUR' });

  it('treats no currencies as all', () => {
    expect(filterEvents([usdHigh, audHigh, eurLow], { currencies: [], impacts: ['high', 'low'] })).toHaveLength(3);
    expect(filterEvents([usdHigh, audHigh, eurLow], { currencies: ['AUD', 'EUR'], impacts: ['high'] })).toEqual([audHigh]);
    expect(filterEvents([usdHigh], { currencies: [], impacts: [] })).toEqual([]);
  });

  it('can keep only today\'s events', () => {
    const now = new Date('2026-11-25T12:00:00Z');
    expect(filterEvents([usdHigh, audHigh, eurLow], { currencies: [], impacts: ['high', 'low'], day: 'today' }, { now, timeZone: NY }))
      .toEqual([usdHigh]);
  });

  it('labels the currency trigger', () => {
    expect(currencyFilterLabel([])).toBe('All currencies');
    expect(currencyFilterLabel(['USD', 'EUR'])).toBe('USD, EUR');
    expect(currencyFilterLabel(['USD', 'EUR', 'GBP', 'JPY'])).toBe('4 currencies');
  });

  it('toggles values in a fixed order', () => {
    expect(toggleInOrder(['JPY'], 'USD', CALENDAR_CURRENCIES)).toEqual(['USD', 'JPY']);
    expect(toggleInOrder(['USD', 'JPY'], 'USD', CALENDAR_CURRENCIES)).toEqual(['JPY']);
  });

  it('labels impacts', () => {
    expect(impactLabel('high')).toBe('High');
    expect(impactLabel('holiday')).toBe('Holiday');
  });
});

describe('upcoming events', () => {
  const now = new Date('2026-11-25T12:00:00Z');
  const past = ev('2026-11-25T11:00:00Z', { impact: 'high' });
  const soonLow = ev('2026-11-25T12:30:00Z');
  const soonHigh = ev('2026-11-25T13:30:00Z', { impact: 'high' });
  const allDay = ev('2026-11-26T00:00:00Z', { impact: 'high', all_day: true });
  const audHigh = ev('2026-11-26T00:30:00Z', { impact: 'high', currency: 'AUD' });
  const farHigh = ev('2026-12-03T13:00:00Z', { impact: 'high' });

  it('finds the next timed event', () => {
    expect(nextUpcomingEvent([soonHigh, past, soonLow, allDay], now)).toBe(soonLow);
    expect(nextUpcomingEvent([past], now)).toBeNull();
  });

  it('lists the next high-impact events within seven days', () => {
    const all = [farHigh, audHigh, soonHigh, allDay, past, soonLow];
    expect(upcomingHighImpact(all, now)).toEqual([soonHigh, audHigh]);
    expect(upcomingHighImpact(all, now, { currencies: ['AUD'] })).toEqual([audHigh]);
    expect(upcomingHighImpact(all, now, { limit: 1 })).toEqual([soonHigh]);
    expect(upcomingHighImpact(all, now, { days: 9 })).toEqual([soonHigh, audHigh, farHigh]);
  });

  it('gives the query window', () => {
    expect(upcomingWindow(now)).toEqual({ from: '2026-11-25T12:00:00.000Z', to: '2026-12-02T12:00:00.000Z' });
  });

  it('counts down', () => {
    expect(countdownText('2026-11-25T12:00:00Z', now)).toBe('now');
    expect(countdownText('not a date', now)).toBe('');
    expect(countdownText('2026-11-25T12:00:30Z', now)).toBe('in under a minute');
    expect(countdownText('2026-11-25T12:12:00Z', now)).toBe('in 12 min');
    expect(countdownText('2026-11-25T15:12:59Z', now)).toBe('in 3 h 12 min');
    expect(countdownText('2026-11-27T15:00:00Z', now)).toBe('in 2 d 3 h');
  });
});

describe('times', () => {
  it('formats event times in the viewer zone', () => {
    expect(formatEventTime(ev('2026-11-25T13:30:00Z'), PP)).toBe('20:30');
    expect(formatEventTime(ev('2026-11-25T13:30:00Z', { all_day: true }), PP)).toBe('All day');
    expect(formatEventTime(ev('2026-11-25T13:30:00Z', { tentative: true }), PP)).toBe('Tentative');
    expect(formatEventWhen(ev('2026-11-24T19:30:00Z'), PP)).toBe('Wed 25 Nov, 02:30');
  });

  it('knows the viewer zone', () => {
    expect(viewerTimeZone()).toMatch(/^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/);
  });

  it('names the zone offset', () => {
    expect(zoneLabel(PP)).toBe('GMT+7');
    expect(zoneLabel('UTC')).toBe('GMT');
    expect(zoneLabel('Not/AZone')).toBe('Not/AZone');
  });

  it('says how long ago', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    expect(timeAgo('2026-11-28T11:59:50Z', now)).toBe('1 min ago');
    expect(timeAgo('2026-11-28T11:15:00Z', now)).toBe('45 min ago');
    expect(timeAgo('2026-11-28T09:00:00Z', now)).toBe('3 h ago');
    expect(timeAgo('2026-11-26T09:00:00Z', now)).toBe('2 d ago');
  });
});

describe('stale check', () => {
  const now = new Date('2026-11-28T12:00:00Z');

  it('flags a sync older than one hour', () => {
    expect(isStale('2026-11-28T11:30:00Z', now)).toBe(false);
    expect(isStale('2026-11-28T10:59:00Z', now)).toBe(true);
    expect(isStale(null, now)).toBe(false);
  });

  it('words the note', () => {
    expect(staleNote({ last_success_at: '2026-11-28T09:00:00Z' }, now)).toBe('Last updated 3 h ago');
    expect(staleNote({ last_success_at: '2026-11-28T11:50:00Z' }, now)).toBeNull();
    expect(staleNote(null, now)).toBeNull();
  });
});

describe('remembered filter', () => {
  it('defaults to all currencies and every impact', () => {
    expect(readCalendarFilter(memoryStorage())).toEqual({
      currencies: [],
      impacts: ['high', 'medium', 'low', 'holiday'],
      day: 'all',
    });
    expect(readCalendarFilter(null)).toEqual({
      currencies: [],
      impacts: ['high', 'medium', 'low', 'holiday'],
      day: 'all',
    });
  });

  it('round-trips a filter', () => {
    const s = memoryStorage();
    writeCalendarFilter(s, { currencies: ['JPY', 'USD'], impacts: ['high'], day: 'today' });
    expect(JSON.parse(s.data[CALENDAR_FILTER_KEY])).toEqual({
      currencies: ['USD', 'JPY'],
      impacts: ['high'],
      day: 'today',
    });
    expect(readCalendarFilter(s)).toEqual({ currencies: ['USD', 'JPY'], impacts: ['high'], day: 'today' });
  });

  it('drops unknown values and bad JSON', () => {
    expect(sanitiseCalendarFilter({ currencies: ['USD', 'XXX'], impacts: 'high', day: 'nope' })).toEqual({
      currencies: ['USD'],
      impacts: ['high', 'medium', 'low', 'holiday'],
      day: 'all',
    });
    expect(readCalendarFilter(memoryStorage({ [CALENDAR_FILTER_KEY]: '{oops' }))).toEqual({
      currencies: [],
      impacts: ['high', 'medium', 'low', 'holiday'],
      day: 'all',
    });
  });

  it('survives storage that throws', () => {
    expect(readCalendarFilter(throwingStorage).currencies).toEqual([]);
    expect(() => writeCalendarFilter(throwingStorage, { currencies: [], impacts: [] })).not.toThrow();
  });
});

describe('prediction metadata helpers', () => {
  it('formats bias and confidence labels with safe defaults', () => {
    expect(predictionBiasInfo('bullish')).toEqual({ label: 'Bullish', symbol: '↑', directional: true });
    expect(predictionBiasInfo('bearish')).toEqual({ label: 'Bearish', symbol: '↓', directional: true });
    expect(predictionBiasInfo('neutral')).toEqual({ label: 'Neutral', symbol: '•', directional: false });
    expect(predictionBiasInfo(null)).toEqual({ label: 'Neutral', symbol: '•', directional: false });
    expect(predictionConfidenceLabel('high')).toBe('High');
    expect(predictionConfidenceLabel('medium')).toBe('Medium');
    expect(predictionConfidenceLabel('low')).toBe('Low');
    expect(predictionConfidenceLabel(null)).toBe('');
  });

  it('words the bias with its currency', () => {
    expect(predictionBiasText('USD', 'bullish')).toBe('USD bullish');
    expect(predictionBiasText('EUR', 'bearish')).toBe('EUR bearish');
    expect(predictionBiasText('JPY', 'neutral')).toBe('JPY neutral');
    expect(predictionBiasText('GBP', 'sideways')).toBe('GBP neutral');
    expect(predictionBiasText('', 'bearish')).toBe('Bearish');
  });
});

describe('AI forecast against consensus', () => {
  const pred = (prediction, forecast, extra = {}) => ({
    currency: 'USD',
    prediction,
    forecast,
    prediction_forecast: forecast,
    ...extra,
  });

  it('compares the prediction with the forecast it was based on', () => {
    expect(predictionVsConsensus(pred('0.3%', '0.2%'))).toBe('above');
    expect(predictionVsConsensus(pred('0.1%', '0.2%'))).toBe('below');
    expect(predictionVsConsensus(pred('-0.1%', '-0.1%'))).toBe('in_line');
    expect(predictionVsConsensus(pred('-0.2%', '-0.1%'))).toBe('below');
    expect(predictionVsConsensus(pred('255K', '248K'))).toBe('above');
    expect(predictionVsConsensus(pred('-130.0B', '-132.5B'))).toBe('above');
    expect(predictionVsConsensus(pred('1.4T', '1.5T'))).toBe('below');
    expect(predictionVsConsensus(pred('2.10M', '2.1M'))).toBe('in_line');
    expect(predictionVsConsensus(pred('0.3%', '<0.1%'))).toBe('above');
    expect(predictionVsConsensus(pred('<0.1%', '<0.1%'))).toBe('in_line');
  });

  it('prefers prediction_forecast and falls back to the current forecast', () => {
    expect(predictionVsConsensus(pred('0.3%', '0.3%', { forecast: '0.2%' }))).toBe('in_line');
    expect(predictionVsConsensus({ prediction: '0.3%', forecast: '0.2%' })).toBe('above');
    expect(predictionVsConsensus({ prediction: '0.3%', forecast: '0.2%', prediction_forecast: null })).toBe('above');
    expect(predictionVsConsensus({ prediction: '0.3%', forecast: '0.2%', prediction_forecast: '  ' })).toBe('above');
  });

  it('returns null without a prediction, a forecast, or comparable numbers', () => {
    expect(predictionVsConsensus(pred(null, '0.2%'))).toBeNull();
    expect(predictionVsConsensus({ prediction: '0.3%', forecast: null })).toBeNull();
    expect(predictionVsConsensus(pred('0.3', '0.2%'))).toBeNull();
    expect(predictionVsConsensus(pred('Hawkish hold', '0.2%'))).toBeNull();
    expect(predictionVsConsensus(pred('0.0%', '<0.1%'))).toBeNull();
    expect(predictionVsConsensus(null)).toBeNull();
  });

  it('scores prediction hits when actual matches the call vs consensus', () => {
    expect(scorePredictionOutcome({
      ...pred('0.3%', '0.2%'),
      actual: '0.4%',
      impact: 'high',
    })).toMatchObject({ hit: true, predictedVs: 'above', actualVs: 'above' });
    expect(scorePredictionOutcome({
      ...pred('0.3%', '0.2%'),
      actual: '0.1%',
      impact: 'high',
    })).toMatchObject({ hit: false, predictedVs: 'above', actualVs: 'below' });
    expect(scorePredictionOutcome({
      ...pred('0.2%', '0.2%'),
      actual: '0.2%',
    })).toMatchObject({ hit: true, predictedVs: 'in_line', actualVs: 'in_line' });
    expect(summarizePredictionScorecard([
      { ...pred('0.3%', '0.2%'), actual: '0.4%', impact: 'high' },
      { ...pred('0.3%', '0.2%'), actual: '0.1%', impact: 'high' },
      { ...pred('86.0', '86.0'), actual: '86.0', impact: 'medium' },
    ])).toMatchObject({ scored: 3, hits: 2, highScored: 2, highHits: 1 });
  });

  it('shows "in line" instead of repeating the consensus number', () => {
    expect(predictionConsensusDisplay(pred('-0.1%', '-0.1%'))).toEqual({
      vs: 'in_line',
      value: null,
      symbol: '≈',
      compact: 'consensus',
      label: 'In line with consensus',
      text: 'In line with consensus',
      consensus: '-0.1%',
      aria: 'AI expects a release in line with the -0.1% consensus',
    });
  });

  it('shows the AI number with its direction against consensus', () => {
    expect(predictionConsensusDisplay(pred('0.3%', '0.2%'))).toEqual({
      vs: 'above',
      value: '0.3%',
      symbol: '↑',
      compact: '0.3%',
      label: 'Above consensus',
      text: '0.3% above consensus',
      consensus: '0.2%',
      aria: 'AI expects 0.3%, above the 0.2% consensus',
    });
    expect(predictionConsensusDisplay(pred('240K', '248K'))).toMatchObject({
      vs: 'below',
      symbol: '↓',
      text: '240K below consensus',
      aria: 'AI expects 240K, below the 248K consensus',
    });
  });

  it('falls back to the plain prediction when it cannot be compared', () => {
    expect(predictionConsensusDisplay(pred('Hawkish hold', '0.2%'))).toEqual({
      vs: null,
      value: 'Hawkish hold',
      symbol: '',
      compact: 'Hawkish hold',
      label: null,
      text: 'Hawkish hold',
      consensus: '0.2%',
      aria: 'AI expects Hawkish hold (consensus 0.2%)',
    });
    expect(predictionConsensusDisplay({ prediction: 'Dovish tilt', forecast: null }).aria).toBe('AI expects Dovish tilt');
    expect(predictionConsensusDisplay({ prediction: null, forecast: '0.2%' })).toBeNull();
  });
});

describe('predictionGoldDirection', () => {
  const dir = (currency, prediction_bias) => predictionGoldDirection({ prediction: '1%', currency, prediction_bias }).direction;

  it('is null without an AI forecast', () => {
    expect(predictionGoldDirection({ currency: 'USD', prediction_bias: 'bullish' })).toBeNull();
  });

  it('moves gold against the US dollar', () => {
    expect(dir('USD', 'bullish')).toBe('bearish');
    expect(dir('USD', 'bearish')).toBe('bullish');
    expect(dir('USD', 'neutral')).toBe('neutral');
    expect(dir('USD', null)).toBe('neutral');
  });

  it('moves gold with the main dollar-index currencies and ignores minor ones', () => {
    expect(dir('EUR', 'bullish')).toBe('bullish');
    expect(dir('JPY', 'bearish')).toBe('bearish');
    expect(dir('NZD', 'bullish')).toBe('neutral');
  });
});
