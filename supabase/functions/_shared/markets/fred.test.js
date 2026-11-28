import { describe, expect, it } from 'vitest';
import { fredObservationsUrl, fredRows, parseFredObservations } from './fred.js';

const obs = (pairs) => ({ observations: pairs.map(([date, value]) => ({ realtime_start: '2026-11-28', realtime_end: '2026-11-28', date, value })) });

describe('fredObservationsUrl', () => {
  it('builds the observations request', () => {
    expect(fredObservationsUrl('UNRATE', 'k&y', '2015-01-01')).toBe(
      'https://api.stlouisfed.org/fred/series/observations?series_id=UNRATE&api_key=k%26y&file_type=json&observation_start=2015-01-01',
    );
  });
});

describe('parseFredObservations', () => {
  it('drops missing values and sorts by date', () => {
    expect(parseFredObservations(obs([['2026-10-01', '4.1'], ['2026-08-01', '.'], ['2026-09-01', '4.2']]))).toEqual([
      { date: '2026-09-01', value: 4.2 },
      { date: '2026-10-01', value: 4.1 },
    ]);
  });

  it('throws FRED error messages', () => {
    expect(() => parseFredObservations({ error_code: 400, error_message: 'Bad Request. The series does not exist.' }))
      .toThrow('Bad Request. The series does not exist.');
    expect(() => parseFredObservations(null)).toThrow('FRED response has no observations');
  });
});

describe('fredRows', () => {
  const entry = { currency: 'USD', indicator: 'cpi_yoy', seriesId: 'CPIAUCSL', transform: 'yoy' };

  it('transforms and tags rows with the series', () => {
    expect(fredRows(entry, obs([['2025-10-01', '327.5'], ['2026-10-01', '337.476']]))).toEqual([
      { currency: 'USD', indicator: 'cpi_yoy', period: '2026-10-01', value: 3.0461, source: 'fred:CPIAUCSL' },
    ]);
  });

  it('throws when nothing is usable', () => {
    expect(() => fredRows(entry, obs([['2026-10-01', '.']]))).toThrow('no observations');
  });
});
