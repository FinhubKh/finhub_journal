import { describe, expect, it, vi } from 'vitest';
import { fredObservationsFetcher, fredObservationsUrl, fredRows, parseFredObservations } from './fred.js';
import { errorText } from './status.js';

const obs = (pairs) => ({ observations: pairs.map(([date, value]) => ({ realtime_start: '2026-11-28', realtime_end: '2026-11-28', date, value })) });

describe('fredObservationsUrl', () => {
  it('builds the observations request', () => {
    expect(fredObservationsUrl('UNRATE', 'k&y', '2015-01-01')).toBe(
      'https://api.stlouisfed.org/fred/series/observations?series_id=UNRATE&api_key=k%26y&file_type=json&observation_start=2015-01-01',
    );
  });
});

describe('fredObservationsFetcher', () => {
  const KEY = 'abcdef0123456789abcdef0123456789';

  it('requests the series and passes the JSON through', async () => {
    const getJson = vi.fn(async () => ({ observations: [] }));
    await expect(fredObservationsFetcher(getJson, KEY)('UNRATE', '2015-01-01')).resolves.toEqual({ observations: [] });
    expect(getJson).toHaveBeenCalledWith(fredObservationsUrl('UNRATE', KEY, '2015-01-01'));
  });

  it('rethrows network errors without the URL (which holds the key)', async () => {
    const url = fredObservationsUrl('UNRATE', KEY, '2015-01-01');
    const fetchFailed = new TypeError(`error sending request for url (${url}): connection refused`);
    const timeout = Object.assign(new Error(`signal timed out (${url})`), { name: 'TimeoutError' });
    const plain = new Error(`failed: ${url}`);
    const messages = [];
    for (const error of [fetchFailed, timeout, plain]) {
      const fetcher = fredObservationsFetcher(async () => { throw error; }, KEY);
      messages.push(await fetcher('UNRATE', '2015-01-01').catch((e) => e.message));
    }
    expect(messages).toEqual([
      'FRED request failed for UNRATE (TypeError)',
      'FRED request failed for UNRATE (TimeoutError)',
      'FRED request failed for UNRATE (network error)',
    ]);
    for (const m of messages) {
      expect(m).not.toContain(KEY);
      expect(m).not.toContain('http');
    }
  });

  it('keeps the HTTP status and FRED\'s own message, minus URLs and keys', async () => {
    const httpError = Object.assign(new Error('Bad Request. The series does not exist.'), {
      status: 400,
      detail: `Bad Request. The series does not exist. See https://api.stlouisfed.org/x?api_key=${KEY}`,
    });
    const fetcher = fredObservationsFetcher(async () => { throw httpError; }, KEY);
    const message = await fetcher('NOPE', '2015-01-01').catch((e) => e.message);
    expect(message).toBe('FRED request failed for NOPE (HTTP 400: Bad Request. The series does not exist. See <url>)');
    const bare = fredObservationsFetcher(async () => { throw Object.assign(new Error('HTTP 503'), { status: 503 }); }, KEY);
    await expect(bare('UNRATE', '2015-01-01')).rejects.toThrow(/^FRED request failed for UNRATE \(HTTP 503\)$/);
  });

  it('still has errorText redaction as a second layer', () => {
    expect(errorText(new Error(`x ${fredObservationsUrl('UNRATE', KEY, '2015-01-01')}`))).not.toContain(KEY);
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
