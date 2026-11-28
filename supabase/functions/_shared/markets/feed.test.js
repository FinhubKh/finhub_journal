import { describe, expect, it } from 'vitest';
import {
  MAX_BAD_EVENT_SHARE,
  droppedSummary,
  feedValue,
  normaliseImpact,
  parseFeedDate,
  parseForexFactoryFeed,
  weekStartOf,
} from './feed.js';
import edgeCases from './fixtures/ff-edge-cases.json';
import julyWeek from './fixtures/ff-week-2026-07-19.json';
import dstWeek from './fixtures/ff-week-2026-11-01-dst.json';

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
  it('converts to UTC and gives the US Eastern calendar date', () => {
    expect(parseFeedDate('2026-11-22T16:45:00-05:00')).toEqual({
      startsAt: '2026-11-22T21:45:00.000Z',
      localDate: '2026-11-22',
    });
    expect(parseFeedDate('2026-07-19T18:45:00-04:00')).toEqual({
      startsAt: '2026-07-19T22:45:00.000Z',
      localDate: '2026-07-19',
    });
  });

  it('takes the Eastern date from the instant, whatever offset the feed writes', () => {
    // Saturday 23:30 EDT, written in UTC: still Saturday in New York.
    expect(parseFeedDate('2026-11-01T03:30:00Z')).toEqual({
      startsAt: '2026-11-01T03:30:00.000Z',
      localDate: '2026-10-31',
    });
    // Sunday 19:00 EST (after the DST change), written in UTC: Monday in UTC, Sunday in New York.
    expect(parseFeedDate('2026-11-02T00:00:00Z').localDate).toBe('2026-11-01');
    expect(parseFeedDate('2026-11-02T09:00:00+09:00').localDate).toBe('2026-11-01');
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
    expect(parseForexFactoryFeed(julyWeek).dropped).toEqual([]);
  });

  it('builds stable, unique ids', () => {
    expect(events[0].id).toBe('NZD|Trade Balance|2026-07-19T22:45:00.000Z|0');
    expect(new Set(events.map((e) => e.id)).size).toBe(69);
  });

  it('stores Eastern clock times as the right UTC instant', () => {
    // CAD CPI is at 08:30 Eastern (12:30 UTC in July).
    const cpi = events.find((e) => e.currency === 'CAD' && e.title === 'CPI m/m');
    expect(cpi.starts_at).toBe('2026-07-20T12:30:00.000Z');
    // US claims at 08:30 Eastern, ECB decision at 08:15 Eastern (14:15 CEST).
    expect(events.find((e) => e.title === 'Unemployment Claims').starts_at).toBe('2026-07-23T12:30:00.000Z');
    expect(events.find((e) => e.title === 'Main Refinancing Rate').starts_at).toBe('2026-07-23T12:15:00.000Z');
  });

  it('keeps Sunday-evening Asia-Pacific releases in the week that starts that Sunday', () => {
    const sunday = events.filter((e) => e.starts_at < '2026-07-20T04:00:00.000Z');
    expect(sunday.map((e) => `${e.currency} ${e.title} ${e.starts_at.slice(11, 16)}`)).toEqual([
      'NZD Trade Balance 22:45',
      'JPY Bank Holiday 23:00',
      'GBP Rightmove HPI m/m 23:01',
      'CNY 1-y Loan Prime Rate 01:00',
      'CNY 5-y Loan Prime Rate 01:00',
    ]);
  });

  it('maps the fields', () => {
    expect(events[0]).toEqual({
      id: 'NZD|Trade Balance|2026-07-19T22:45:00.000Z|0',
      currency: 'NZD',
      title: 'Trade Balance',
      starts_at: '2026-07-19T22:45:00.000Z',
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

describe('parseForexFactoryFeed: DST change week (2026-11-01, mixed -04:00 / -05:00)', () => {
  const parsed = parseForexFactoryFeed(dstWeek);
  const byTitle = (title) => parsed.events.filter((e) => e.title === title);

  it('reads the week, dropping the one event before Sunday 00:00 Eastern', () => {
    expect(parsed.weekStart).toBe('2026-11-01');
    expect(parsed.total).toBe(24);
    expect(parsed.events).toHaveLength(23);
    expect(parsed.dropped).toEqual([{ index: 1, reason: 'outside the week of 2026-11-01 (2026-10-31 Eastern)' }]);
    expect(byTitle('OPEC Meetings')).toEqual([]);
  });

  it('converts both offsets', () => {
    // Sunday 01:00 EDT, before the 02:00 change.
    expect(byTitle('Daylight Saving Time Shift')[0]).toMatchObject({ starts_at: '2026-11-01T05:00:00.000Z', impact: 'holiday' });
    // Friday 08:30 EST.
    expect(byTitle('Non-Farm Employment Change')[0].starts_at).toBe('2026-11-06T13:30:00.000Z');
    // Saturday 23:59 EST is Sunday in UTC but still this week.
    expect(byTitle('Federal Budget Balance')[0].starts_at).toBe('2026-11-08T04:59:00.000Z');
  });

  it('keeps Sunday-evening NZD / AUD / JPY releases in this week', () => {
    const sunday = parsed.events.filter((e) => ['NZD', 'AUD', 'JPY'].includes(e.currency) && e.starts_at < '2026-11-02T05:00:00.000Z');
    expect(sunday.map((e) => `${e.currency} ${e.title} ${e.starts_at}`)).toEqual([
      'NZD Building Consents m/m 2026-11-01T21:45:00.000Z',
      'AUD MI Inflation Gauge m/m 2026-11-02T00:00:00.000Z',
      'AUD ANZ Job Advertisements m/m 2026-11-02T00:30:00.000Z',
      'JPY Final Manufacturing PMI 2026-11-02T00:30:00.000Z',
    ]);
  });

  it('handles a feed written entirely in UTC ("Z") the same way', () => {
    // Decision: accepted. The week comes from each instant's US Eastern date, not from the
    // date as written, so the same events land in the same week and the same one is dropped.
    const allZ = dstWeek.map((e) => ({ ...e, date: new Date(e.date).toISOString().replace('.000Z', 'Z') }));
    expect(allZ[0].date).toBe('2026-11-01T03:30:00Z');
    expect(parseForexFactoryFeed(allZ)).toEqual(parsed);
  });
});

describe('parseForexFactoryFeed: bad events are dropped, a broken feed changes nothing', () => {
  const good = { title: 'CPI y/y', country: 'AUD', date: '2026-11-24T19:30:00-05:00', impact: 'High' };
  /** n good events with distinct titles in the week of 2026-11-22. */
  const goodEvents = (n) => Array.from({ length: n }, (_, i) => ({ ...good, title: `Event ${i + 1}` }));

  it('rejects a feed that is not a non-empty list', () => {
    expect(() => parseForexFactoryFeed({ events: [] })).toThrow('Feed is not a list of events');
    expect(() => parseForexFactoryFeed(null)).toThrow('Feed is not a list of events');
    expect(() => parseForexFactoryFeed([])).toThrow('Feed has no events');
  });

  it('allows at most 5% bad events', () => {
    expect(MAX_BAD_EVENT_SHARE).toBe(0.05);
  });

  it('drops and reports each kind of bad event', () => {
    const bads = [
      { ...good, title: '' },
      { ...good, title: 'x'.repeat(201) },
      { ...good, country: '' },
      { ...good, country: 'Euro' },
      { ...good, date: '11-24-2026' },
      { ...good, impact: 'Severe' },
      'oops',
      { ...good, forecast: { v: 1 } },
    ];
    for (const bad of bads) {
      const res = parseForexFactoryFeed([...goodEvents(19), bad]);
      expect(res.events).toHaveLength(19);
      expect(res.total).toBe(20);
      expect(res.dropped).toHaveLength(1);
      expect(res.dropped[0].index).toBe(20);
    }
    const reasons = bads.map((bad) => parseForexFactoryFeed([...goodEvents(19), bad]).dropped[0].reason);
    expect(reasons).toEqual([
      'missing or overlong title',
      'missing or overlong title',
      'bad currency ""',
      'bad currency "Euro"',
      'bad date "11-24-2026"',
      'unknown impact "Severe"',
      'not an object',
      'value is not text',
    ]);
  });

  it('drops events outside the main week (the week of most events)', () => {
    const nextWeek = { ...good, title: 'Late', date: '2026-11-29T19:30:00-05:00' };
    const res = parseForexFactoryFeed([nextWeek, ...goodEvents(20)]);
    expect(res.weekStart).toBe('2026-11-22');
    expect(res.events.map((e) => e.title)).not.toContain('Late');
    expect(res.dropped).toEqual([{ index: 1, reason: 'outside the week of 2026-11-22 (2026-11-29 Eastern)' }]);
  });

  it('numbers duplicate ids among the kept events only', () => {
    const res = parseForexFactoryFeed([...goodEvents(19), { ...good, impact: 'Severe' }, good, good]);
    expect(res.events.filter((e) => e.title === 'CPI y/y').map((e) => e.id.split('|')[3])).toEqual(['0', '1']);
  });

  it('rejects the run when more than 5% of the events are bad', () => {
    // 2 of 20 = 10%.
    const twoBad = [...goodEvents(18), { ...good, impact: 'Severe' }, { ...good, title: '' }];
    expect(() => parseForexFactoryFeed(twoBad)).toThrow(
      'Feed rejected: 2 of 20 events are bad (more than 5%): event 19: unknown impact "Severe"; event 20: missing or overlong title',
    );
    // Out-of-week events count as bad too: 2 of 21.
    const late = { ...good, date: '2026-11-29T19:30:00-05:00' };
    expect(() => parseForexFactoryFeed([...goodEvents(19), late, late])).toThrow('Feed rejected: 2 of 21 events are bad');
    // One bad event in a small feed is already more than 5%.
    expect(() => parseForexFactoryFeed([good, { ...good, title: '' }])).toThrow('Feed rejected: 1 of 2 events are bad');
  });

  it('rejects a feed with no clear main week', () => {
    const nextWeek = (e) => ({ ...e, date: '2026-11-29T19:30:00-05:00' });
    expect(() => parseForexFactoryFeed([...goodEvents(2), ...goodEvents(2).map(nextWeek)])).toThrow(
      'Feed has no main week (2026-11-22: 2 events, 2026-11-29: 2 events)',
    );
    expect(() => parseForexFactoryFeed([{ ...good, impact: 'Severe' }])).toThrow('Feed has no valid events');
  });
});

describe('droppedSummary', () => {
  it('counts the dropped events and names the first few', () => {
    expect(droppedSummary([], 69)).toBeNull();
    expect(droppedSummary([{ index: 1, reason: 'outside the week of 2026-11-01 (2026-10-31 Eastern)' }], 24)).toBe(
      'Dropped 1 of 24 feed events: event 1: outside the week of 2026-11-01 (2026-10-31 Eastern)',
    );
    const many = [1, 2, 3, 4, 5].map((index) => ({ index, reason: 'bad date "x"' }));
    expect(droppedSummary(many, 200)).toBe(
      'Dropped 5 of 200 feed events: event 1: bad date "x"; event 2: bad date "x"; event 3: bad date "x"; and 2 more',
    );
  });
});
