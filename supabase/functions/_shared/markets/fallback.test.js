import { describe, expect, it } from 'vitest';
import { RELEASE_ZONES, calendarFallbackRows, parsePercent, releaseDate } from './fallback.js';
import { MACRO_CURRENCIES } from './macroSeries.js';

const ev = (title, startsAt, fields = {}) => ({ currency: 'GBP', title, starts_at: startsAt, actual: null, ...fields });

describe('parsePercent', () => {
  it('reads plain percents only', () => {
    expect(parsePercent('4.3%')).toBe(4.3);
    expect(parsePercent(' -0.5% ')).toBe(-0.5);
    expect(parsePercent('4%')).toBe(4);
    expect(parsePercent('<0.1%')).toBeNull();
    expect(parsePercent('250M')).toBeNull();
    expect(parsePercent('3.37|1.1')).toBeNull();
    expect(parsePercent('4.3')).toBeNull();
    expect(parsePercent(null)).toBeNull();
  });
});

describe('calendarFallbackRows', () => {
  const entry = { currency: 'GBP', indicator: 'cpi_yoy', titles: ['CPI y/y'] };

  it('turns each actual into a value dated by its release', () => {
    const events = [
      ev('CPI y/y', '2026-11-18T07:00:00+00:00'),
      ev('CPI y/y', '2026-10-21T06:00:00+00:00', { actual: '3.6%' }),
      ev('CPI y/y', '2026-09-16T06:00:00+00:00', { actual: '3.8%' }),
    ];
    expect(calendarFallbackRows(events, entry)).toEqual([
      { currency: 'GBP', indicator: 'cpi_yoy', period: '2026-09-16', value: 3.8, source: 'calendar:CPI y/y' },
      { currency: 'GBP', indicator: 'cpi_yoy', period: '2026-10-21', value: 3.6, source: 'calendar:CPI y/y' },
    ]);
  });

  it('dates a release in the releasing country, not in UTC', () => {
    // JPY national CPI at 08:30 JST is 23:30 UTC the day before.
    const jpy = { currency: 'JPY', indicator: 'cpi_yoy', titles: ['National Core CPI y/y'] };
    expect(calendarFallbackRows([
      { currency: 'JPY', title: 'National Core CPI y/y', starts_at: '2026-10-22T23:30:00Z', actual: '2.9%' },
    ], jpy)).toEqual([
      { currency: 'JPY', indicator: 'cpi_yoy', period: '2026-10-23', value: 2.9, source: 'calendar:National Core CPI y/y' },
    ]);
    // NZD CPI at 10:45 NZDT is 21:45 UTC the day before.
    const nzd = { currency: 'NZD', indicator: 'cpi_yoy', titles: ['CPI y/y'] };
    expect(calendarFallbackRows([
      { currency: 'NZD', title: 'CPI y/y', starts_at: '2026-10-20T21:45:00Z', actual: '3.0%' },
    ], nzd)[0].period).toBe('2026-10-21');
  });

  it('knows the zone of every macro currency', () => {
    expect(Object.keys(RELEASE_ZONES)).toEqual(MACRO_CURRENCIES);
    expect(releaseDate('2026-10-22T23:30:00Z', 'JPY')).toBe('2026-10-23');
    expect(releaseDate('2026-10-22T23:30:00Z', 'USD')).toBe('2026-10-22');
    expect(releaseDate('2026-10-22T23:30:00Z', 'AUD')).toBe('2026-10-23');
    expect(releaseDate('2026-11-05T12:00:00Z', 'GBP')).toBe('2026-11-05');
    // Unknown currencies fall back to UTC.
    expect(releaseDate('2026-10-22T23:30:00Z', 'CNY')).toBe('2026-10-22');
    expect(releaseDate('not a date', 'USD')).toBeNull();
  });

  it('has nothing until an actual is known', () => {
    expect(calendarFallbackRows([ev('CPI y/y', '2026-11-18T07:00:00Z')], entry)).toEqual([]);
  });

  it('ignores other currencies, other titles and values that are not percents', () => {
    const events = [
      ev('CPI y/y', '2026-10-21T06:00:00Z', { actual: '<4%' }),
      ev('Core CPI y/y', '2026-10-21T06:00:00Z', { actual: '3.4%' }),
      { ...ev('CPI y/y', '2026-10-22T00:30:00Z', { actual: '4.3%' }), currency: 'AUD' },
    ];
    expect(calendarFallbackRows(events, entry)).toEqual([]);
  });

  it('uses the first title that yields a value', () => {
    const cad = { currency: 'CAD', indicator: 'cpi_yoy', titles: ['CPI y/y', 'Median CPI y/y'] };
    const events = [
      { ...ev('CPI y/y', '2026-10-21T12:30:00Z'), currency: 'CAD' },
      { ...ev('Median CPI y/y', '2026-10-21T12:30:00Z', { actual: '2.1%' }), currency: 'CAD' },
    ];
    expect(calendarFallbackRows(events, cad)).toEqual([
      { currency: 'CAD', indicator: 'cpi_yoy', period: '2026-10-21', value: 2.1, source: 'calendar:Median CPI y/y' },
    ]);
  });
});
