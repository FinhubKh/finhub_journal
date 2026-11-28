import { describe, expect, it } from 'vitest';
import {
  MACRO_CURRENCIES,
  MACRO_INDICATORS,
  MACRO_TRANSFORMS,
  macroSeriesFor,
  macroSeriesList,
} from './macroSeries.js';

describe('macro series config', () => {
  it('covers the eight currencies and four indicators in display order', () => {
    expect(MACRO_CURRENCIES).toEqual(['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD']);
    expect(MACRO_INDICATORS).toEqual(['policy_rate', 'cpi_yoy', 'gdp_qoq', 'unemployment']);
    const list = macroSeriesList();
    expect(list).toHaveLength(32);
    expect(list.slice(0, 2).map((e) => [e.currency, e.indicator])).toEqual([['USD', 'policy_rate'], ['USD', 'cpi_yoy']]);
  });

  it('takes every policy rate from BIS, 18 pairs from FRED and 6 from the calendar', () => {
    const list = macroSeriesList();
    expect(list.filter((e) => e.kind === 'bis').map((e) => e.bisKey)).toEqual([
      'D.US', 'D.XM', 'D.GB', 'D.JP', 'D.AU', 'D.CA', 'D.CH', 'D.NZ',
    ]);
    expect(list.filter((e) => e.kind === 'bis').every((e) => e.indicator === 'policy_rate')).toBe(true);
    expect(list.filter((e) => e.kind === 'fred')).toHaveLength(18);
    expect(list.filter((e) => e.kind === 'calendar').map((e) => `${e.currency} ${e.indicator}`)).toEqual([
      'EUR unemployment', 'GBP cpi_yoy', 'JPY cpi_yoy', 'AUD cpi_yoy', 'CAD cpi_yoy', 'NZD cpi_yoy',
    ]);
  });

  it('gives every entry a valid source and period', () => {
    for (const entry of macroSeriesList()) {
      if (entry.kind === 'fred') {
        expect(entry.seriesId).toMatch(/^[A-Z0-9]+$/);
        expect(MACRO_TRANSFORMS).toContain(entry.transform);
        expect(['month', 'quarter']).toContain(entry.period);
      } else if (entry.kind === 'bis') {
        expect(entry.bisKey).toMatch(/^D\.[A-Z]{2}$/);
        expect(entry).toMatchObject({ transform: 'monthly_last', period: 'month' });
      } else {
        expect(entry.titles.length).toBeGreaterThan(0);
        expect(entry.period).toBe('release');
      }
    }
  });

  it('labels GDP by quarter everywhere', () => {
    for (const c of MACRO_CURRENCIES) expect(macroSeriesFor(c, 'gdp_qoq').period).toBe('quarter');
  });

  it('labels and notes what the sources measure', () => {
    expect(macroSeriesFor('EUR', 'policy_rate').label).toBe('Deposit rate');
    expect(macroSeriesFor('USD', 'policy_rate').note).toBe('mid-point of the Fed funds target range');
    expect(macroSeriesFor('CHF', 'cpi_yoy').note).toBe('HICP (Eurostat), not the national CPI');
    expect(macroSeriesFor('CHF', 'unemployment').note).toBe('ILO rate, quarterly');
  });

  it('takes CAD and JPY CPI from the one calendar title it is, and says it is not headline CPI', () => {
    expect(macroSeriesFor('CAD', 'cpi_yoy')).toMatchObject({
      kind: 'calendar',
      titles: ['Median CPI y/y'],
      note: 'CPI-median (a Bank of Canada core measure), not headline CPI',
    });
    expect(macroSeriesFor('JPY', 'cpi_yoy')).toMatchObject({
      kind: 'calendar',
      titles: ['National Core CPI y/y'],
      note: 'national core CPI (excludes fresh food), not headline CPI',
    });
    for (const entry of macroSeriesList().filter((e) => e.kind === 'calendar')) {
      expect(entry.titles).toHaveLength(1);
    }
  });

  it('looks up one pair', () => {
    expect(macroSeriesFor('JPY', 'policy_rate')).toEqual({
      kind: 'bis', bisKey: 'D.JP', transform: 'monthly_last', period: 'month',
    });
    expect(macroSeriesFor('SEK', 'policy_rate')).toBeNull();
    expect(macroSeriesFor('USD', 'gdp')).toBeNull();
  });
});
