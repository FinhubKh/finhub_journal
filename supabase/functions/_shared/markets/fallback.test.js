import { describe, expect, it } from 'vitest';
import { calendarFallbackRows, parsePercent } from './fallback.js';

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
