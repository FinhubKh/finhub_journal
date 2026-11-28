import { describe, expect, it, vi } from 'vitest';
import { bisCsvFetcher, bisDataUrl, bisRows, parseBisCsv, splitCsvLine } from './bis.js';
import auFull from './fixtures/bis-cbpol-au-full.csv?raw';
import jpDataOnly from './fixtures/bis-cbpol-jp-dataonly.csv?raw';

describe('bisDataUrl', () => {
  it('builds the WS_CBPOL request', () => {
    expect(bisDataUrl('D.JP', '2015-01-01')).toBe(
      'https://stats.bis.org/api/v1/data/WS_CBPOL/D.JP/all?startPeriod=2015-01-01&format=csv&detail=dataonly',
    );
  });
});

describe('splitCsvLine', () => {
  it('splits plain and quoted fields', () => {
    expect(splitCsvLine('D,JP,2026-11-24,1.25')).toEqual(['D', 'JP', '2026-11-24', '1.25']);
    expect(splitCsvLine('a,"b, c","say ""hi""",')).toEqual(['a', 'b, c', 'say "hi"', '']);
  });
});

describe('parseBisCsv', () => {
  it('reads the dataonly format (live sample, 2026-11-28)', () => {
    const points = parseBisCsv(jpDataOnly);
    expect(points).toHaveLength(7);
    expect(points[points.length - 1]).toEqual({ date: '2026-11-24', value: 1.25 });
  });

  it('finds the columns by name in the full format, quoted fields included', () => {
    expect(parseBisCsv(auFull)).toEqual([
      { date: '2026-11-18', value: 4.85 },
      { date: '2026-11-19', value: 4.85 },
    ]);
  });

  it('drops empty values and sorts', () => {
    const text = 'FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\r\nD,GB,2026-11-23,4\r\nD,GB,2026-11-21,\r\nD,GB,2026-11-20,4.25\r\n';
    expect(parseBisCsv(text)).toEqual([
      { date: '2026-11-20', value: 4.25 },
      { date: '2026-11-23', value: 4 },
    ]);
  });

  it('rejects responses that are not the expected CSV', () => {
    expect(() => parseBisCsv('<html>NoResultsFound</html>')).toThrow('BIS response has no TIME_PERIOD / OBS_VALUE columns');
    expect(() => parseBisCsv('')).toThrow('BIS response has no TIME_PERIOD / OBS_VALUE columns');
  });
});

describe('bisCsvFetcher', () => {
  it('requests the series and passes the CSV through', async () => {
    const getText = vi.fn(async () => 'csv');
    await expect(bisCsvFetcher(getText)('D.US', '2015-01-01')).resolves.toBe('csv');
    expect(getText).toHaveBeenCalledWith(bisDataUrl('D.US', '2015-01-01'));
  });

  it('rethrows fetch and HTTP errors without the URL', async () => {
    const url = bisDataUrl('D.US', '2015-01-01');
    const cases = [
      [new TypeError(`error sending request for url (${url})`), 'BIS request failed for D.US (TypeError)'],
      [Object.assign(new Error('HTTP 404'), { status: 404 }), 'BIS request failed for D.US (HTTP 404)'],
    ];
    for (const [error, expected] of cases) {
      const message = await bisCsvFetcher(async () => { throw error; })('D.US', '2015-01-01').catch((e) => e.message);
      expect(message).toBe(expected);
    }
  });
});

describe('bisRows', () => {
  it('keeps the last daily value of each month, tagged with the key', () => {
    const entry = { currency: 'JPY', indicator: 'policy_rate', bisKey: 'D.JP', transform: 'monthly_last' };
    const text = 'FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\nD,JP,2026-09-22,1\nD,JP,2026-09-30,1.25\nD,JP,2026-11-24,1.25\n';
    expect(bisRows(entry, text)).toEqual([
      { currency: 'JPY', indicator: 'policy_rate', period: '2026-09-01', value: 1.25, source: 'bis:D.JP' },
      { currency: 'JPY', indicator: 'policy_rate', period: '2026-11-01', value: 1.25, source: 'bis:D.JP' },
    ]);
  });

  it('throws when nothing is usable', () => {
    const entry = { currency: 'JPY', indicator: 'policy_rate', bisKey: 'D.JP', transform: 'monthly_last' };
    expect(() => bisRows(entry, 'FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\n')).toThrow('no observations');
  });
});
