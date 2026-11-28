import { describe, expect, it } from 'vitest';
import {
  feedValue,
  normaliseImpact,
  parseFeedDate,
  parseForexFactoryFeed,
  weekStartOf,
} from './feed.js';
import edgeCases from './fixtures/ff-edge-cases.json';
import julyWeek from './fixtures/ff-week-2026-07-19.json';

describe('normaliseImpact', () => {
  it('maps the feed impacts to the table values', () => {
    expect(normaliseImpact('High')).toBe('high');
    expect(normaliseImpact(' medium ')).toBe('medium');
    expect(normaliseImpact('Low')).toBe('low');
    expect(normaliseImpact('Holiday')).toBe('holiday');
    expect(normaliseImpact('Non-Economic')).toBe('holiday');
  });

  it('rejects anything else', () => {
    expect(() => normaliseImpact('Red')).toThrow('unknown impact "Red"');
    expect(() => normaliseImpact('')).toThrow();
    expect(() => normaliseImpact('constructor')).toThrow();
  });
});

describe('feedValue', () => {
  it('keeps the text as given and turns empty into null', () => {
    expect(feedValue('0.3%')).toBe('0.3%');
    expect(feedValue(' 250M ')).toBe('250M');
    expect(feedValue('<0.1%')).toBe('<0.1%');
    expect(feedValue('')).toBeNull();
    expect(feedValue(undefined)).toBeNull();
    expect(feedValue(null)).toBeNull();
    expect(feedValue(4.5)).toBe('4.5');
  });

  it('rejects objects', () => {
    expect(() => feedValue({})).toThrow('value is not text');
  });
});

describe('weekStartOf', () => {
  it('returns the Sunday on or before the date', () => {
    expect(weekStartOf('2026-11-22')).toBe('2026-11-22');
    expect(weekStartOf('2026-11-28')).toBe('2026-11-22');
    expect(weekStartOf('2026-11-23')).toBe('2026-11-22');
    expect(weekStartOf('2027-01-02')).toBe('2026-12-27');
  });
});

describe('parseFeedDate', () => {
  it('converts to UTC and keeps the feed calendar date', () => {
    expect(parseFeedDate('2026-11-22T16:45:00-05:00')).toEqual({
      startsAt: '2026-11-22T21:45:00.000Z',
      localDate: '2026-11-22',
    });
    expect(parseFeedDate('2026-07-19T22:45:00-04:00')).toEqual({
      startsAt: '2026-07-20T02:45:00.000Z',
      localDate: '2026-07-19',
    });
  });

  it('rejects dates without a zone or time', () => {
    expect(() => parseFeedDate('2026-11-22')).toThrow('bad date');
    expect(() => parseFeedDate('2026-11-22T16:45:00')).toThrow('bad date');
    expect(() => parseFeedDate('11-22-2026')).toThrow('bad date');
    expect(() => parseFeedDate('2026-13-45T10:00:00Z')).toThrow('bad date');
  });
});

describe('parseForexFactoryFeed: sample week (backend/.cache/economic-calendar.json)', () => {
  const { weekStart, events } = parseForexFactoryFeed(julyWeek);

  it('reads every event into one week', () => {
    expect(weekStart).toBe('2026-07-19');
    expect(events).toHaveLength(69);
  });

  it('builds stable, unique ids', () => {
    expect(events[0].id).toBe('NZD|Trade Balance|2026-07-20T02:45:00.000Z|0');
    expect(new Set(events.map((e) => e.id)).size).toBe(69);
  });

  it('maps the fields', () => {
    expect(events[0]).toEqual({
      id: 'NZD|Trade Balance|2026-07-20T02:45:00.000Z|0',
      currency: 'NZD',
      title: 'Trade Balance',
      starts_at: '2026-07-20T02:45:00.000Z',
      all_day: false,
      tentative: false,
      impact: 'low',
      actual: null,
      forecast: '250M',
      previous: '800M',
    });
  });

  it('marks holidays all-day', () => {
    const holiday = events.find((e) => e.title === 'Bank Holiday');
    expect(holiday).toMatchObject({ currency: 'JPY', impact: 'holiday', all_day: true, forecast: null });
  });

  it('counts impacts as the sample does', () => {
    const count = (impact) => events.filter((e) => e.impact === impact).length;
    expect([count('high'), count('medium'), count('low'), count('holiday')]).toEqual([11, 10, 47, 1]);
  });
});

describe('parseForexFactoryFeed: edge cases (spec §7)', () => {
  const { weekStart, events } = parseForexFactoryFeed(edgeCases);
  const byTitle = (title) => events.filter((e) => e.title === title);

  it('reads the week from the US Eastern dates', () => {
    expect(weekStart).toBe('2026-11-22');
    // Saturday 23:59 Eastern is Sunday in UTC but still in this week.
    expect(byTitle('Goods Trade Balance')[0].starts_at).toBe('2026-11-29T04:59:00.000Z');
  });

  it('unescapes titles', () => {
    expect(byTitle('CPI y/y')).toHaveLength(1);
  });

  it('numbers duplicates of the same title, currency and minute in feed order', () => {
    expect(byTitle('FOMC Member Speaks').map((e) => e.id)).toEqual([
      'USD|FOMC Member Speaks|2026-11-25T17:00:00.000Z|0',
      'USD|FOMC Member Speaks|2026-11-25T17:00:00.000Z|1',
    ]);
  });

  it('keeps values that are not plain numbers', () => {
    expect(byTitle('German 10-y Bond Auction')[0].previous).toBe('3.37|1.1');
    expect(byTitle('Trade Balance')[0]).toMatchObject({ forecast: '250M', previous: '<0.1%' });
    expect(byTitle('Goods Trade Balance')[0].forecast).toBe('-135.9B');
  });

  it('reads an actual when the feed has one', () => {
    expect(byTitle('Prelim GDP q/q')[0]).toMatchObject({ actual: '3.6%', forecast: '3.5%', previous: '3.4%' });
  });

  it('reads All Day and Tentative times', () => {
    expect(byTitle('OPEC-JMMC Meetings')[0]).toMatchObject({ currency: 'ALL', all_day: true, tentative: false });
    expect(byTitle('Monetary Policy Statement')[0]).toMatchObject({ all_day: false, tentative: true });
  });

  it('treats holidays and non-economic events as all-day holidays', () => {
    const holidays = byTitle('Bank Holiday');
    expect(holidays.map((e) => [e.currency, e.impact, e.all_day])).toEqual([
      ['JPY', 'holiday', true],
      ['USD', 'holiday', true],
    ]);
  });
});

describe('parseForexFactoryFeed: broken feeds change nothing', () => {
  const good = { title: 'CPI y/y', country: 'AUD', date: '2026-11-24T19:30:00-05:00', impact: 'High' };

  it('rejects a feed that is not a non-empty list', () => {
    expect(() => parseForexFactoryFeed({ events: [] })).toThrow('Feed is not a list of events');
    expect(() => parseForexFactoryFeed(null)).toThrow('Feed is not a list of events');
    expect(() => parseForexFactoryFeed([])).toThrow('Feed has no events');
  });

  it('names the first bad event', () => {
    expect(() => parseForexFactoryFeed([good, { ...good, title: '' }])).toThrow('Feed event 2: missing or overlong title');
    expect(() => parseForexFactoryFeed([{ ...good, country: 'Euro' }])).toThrow('Feed event 1: bad currency "Euro"');
    expect(() => parseForexFactoryFeed([{ ...good, date: '11-24-2026' }])).toThrow('Feed event 1: bad date');
    expect(() => parseForexFactoryFeed([{ ...good, impact: 'Severe' }])).toThrow('Feed event 1: unknown impact');
    expect(() => parseForexFactoryFeed([good, 'oops'])).toThrow('Feed event 2: not an object');
    expect(() => parseForexFactoryFeed([{ ...good, forecast: { v: 1 } }])).toThrow('Feed event 1: value is not text');
  });

  it('rejects a feed that spans two weeks', () => {
    const nextWeek = { ...good, date: '2026-11-29T19:30:00-05:00' };
    expect(() => parseForexFactoryFeed([good, nextWeek])).toThrow('Feed spans more than one week (2026-11-22, 2026-11-29)');
  });
});
