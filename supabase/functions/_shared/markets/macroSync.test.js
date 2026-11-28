import { describe, expect, it, vi } from 'vitest';
import { NO_FRED_KEY, postgrestInList, runMacroSync } from './macroSync.js';

const NOW = new Date('2026-11-28T06:00:00.000Z');

/** A FRED response with points a quarter and a year apart (enough for every transform). */
function fredJson() {
  return {
    observations: [
      { date: '2025-10-01', value: '100' },
      { date: '2026-07-01', value: '101' },
      { date: '2026-10-01', value: '103' },
    ],
  };
}

const BIS_CSV = 'FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\nD,US,2026-10-30,4.125\nD,US,2026-11-24,3.875\n';

const calendarEvents = [
  { currency: 'GBP', title: 'CPI y/y', starts_at: '2026-10-21T06:00:00+00:00', actual: '3.6%' },
  { currency: 'GBP', title: 'CPI y/y', starts_at: '2026-11-18T07:00:00+00:00', actual: null },
];

function deps(overrides = {}) {
  return {
    fetchBisCsv: vi.fn(async () => BIS_CSV),
    fetchObservations: vi.fn(async () => fredJson()),
    loadCalendarEvents: vi.fn(async () => calendarEvents),
    upsertRows: vi.fn(async () => {}),
    deleteOtherSources: vi.fn(async () => {}),
    recordStatus: vi.fn(async () => {}),
    now: () => NOW,
    ...overrides,
  };
}

describe('runMacroSync', () => {
  it('loads BIS, FRED and the calendar fallback', async () => {
    const d = deps();
    const res = await runMacroSync(d);
    expect(d.fetchBisCsv).toHaveBeenCalledTimes(8);
    expect(d.fetchBisCsv).toHaveBeenCalledWith('D.XM', '2015-01-01');
    expect(d.fetchObservations).toHaveBeenCalledTimes(18);
    expect(d.fetchObservations).toHaveBeenCalledWith('UNRATE', '2015-01-01');
    expect(d.loadCalendarEvents).toHaveBeenCalledWith({
      currencies: ['EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'NZD'],
      titles: ['Unemployment Rate', 'CPI y/y', 'National Core CPI y/y', 'Median CPI y/y'],
    });
    // 8 BIS + 18 FRED series + the one calendar pair with a value.
    expect(d.upsertRows).toHaveBeenCalledTimes(27);
    expect(d.upsertRows).toHaveBeenCalledWith([
      { currency: 'USD', indicator: 'policy_rate', period: '2026-10-01', value: 4.125, source: 'bis:D.US' },
      { currency: 'USD', indicator: 'policy_rate', period: '2026-11-01', value: 3.875, source: 'bis:D.US' },
    ]);
    expect(d.upsertRows).toHaveBeenCalledWith([
      { currency: 'GBP', indicator: 'cpi_yoy', period: '2026-10-21', value: 3.6, source: 'calendar:CPI y/y' },
    ]);
    expect(res.ok).toBe(true);
    expect(res.failures).toEqual([]);
    expect(res.unavailable).toEqual(['EUR unemployment', 'JPY cpi_yoy', 'AUD cpi_yoy', 'CAD cpi_yoy', 'NZD cpi_yoy']);
    expect(d.recordStatus).toHaveBeenCalledWith({ last_success_at: NOW.toISOString(), last_error: null, last_error_at: null });
  });

  it('removes rows of other sources after writing a pair, so a history never mixes sources', async () => {
    const d = deps();
    await runMacroSync(d);
    // Once per written pair: 8 BIS + 18 FRED + 1 calendar.
    expect(d.deleteOtherSources).toHaveBeenCalledTimes(27);
    expect(d.deleteOtherSources).toHaveBeenCalledWith({ currency: 'USD', indicator: 'policy_rate', sources: ['bis:D.US'] });
    expect(d.deleteOtherSources).toHaveBeenCalledWith({ currency: 'USD', indicator: 'unemployment', sources: ['fred:UNRATE'] });
    expect(d.deleteOtherSources).toHaveBeenCalledWith({ currency: 'GBP', indicator: 'cpi_yoy', sources: ['calendar:CPI y/y'] });
    // Each delete follows its own upsert.
    const upsertOrder = d.upsertRows.mock.invocationCallOrder;
    const deleteOrder = d.deleteOtherSources.mock.invocationCallOrder;
    expect(Math.min(...deleteOrder)).toBeGreaterThan(Math.min(...upsertOrder));
    // Pairs without values are left alone.
    expect(d.deleteOtherSources).not.toHaveBeenCalledWith(expect.objectContaining({ currency: 'NZD', indicator: 'cpi_yoy' }));
  });

  it('does not remove anything when the upsert failed', async () => {
    const d = deps({ upsertRows: vi.fn(async (rows) => { if (rows[0].source === 'fred:UNRATE') throw new Error('upsert failed'); }) });
    const res = await runMacroSync(d);
    expect(d.deleteOtherSources).not.toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD', indicator: 'unemployment' }));
    expect(res.failures).toEqual(['USD unemployment (UNRATE): upsert failed']);
  });

  it('keeps the written rows and reports it when the clean-up fails', async () => {
    const d = deps({
      deleteOtherSources: vi.fn(async ({ currency, indicator }) => {
        if (currency === 'GBP' && indicator === 'cpi_yoy') throw new Error('permission denied');
      }),
    });
    const res = await runMacroSync(d);
    expect(res.ok).toBe(true);
    expect(res.written).toBe((await runMacroSync(deps())).written);
    expect(res.failures).toEqual(['GBP cpi_yoy (calendar): other sources not removed: permission denied']);
  });

  it('skips and reports one failing series, keeping the others', async () => {
    const d = deps({
      fetchObservations: vi.fn(async (id) => {
        if (id === 'UNRATE') throw new Error('error sending request for url (https://api.stlouisfed.org/fred/series/observations?series_id=UNRATE&api_key=SECRET)');
        return fredJson();
      }),
      fetchBisCsv: vi.fn(async (key) => {
        if (key === 'D.NZ') throw new Error('HTTP 503');
        return BIS_CSV;
      }),
    });
    const res = await runMacroSync(d);
    expect(res.ok).toBe(true);
    expect(res.failures).toEqual([
      'USD unemployment (UNRATE): error sending request for url (https://api.stlouisfed.org/fred/series/observations?series_id=UNRATE&api_key=***)',
      'NZD policy_rate (D.NZ): HTTP 503',
    ]);
    expect(d.upsertRows).toHaveBeenCalledTimes(25);
    const patch = d.recordStatus.mock.calls[0][0];
    expect(patch.last_success_at).toBe(NOW.toISOString());
    expect(patch.last_error).toMatch(/^USD unemployment \(UNRATE\): error sending request/);
    expect(patch.last_error).not.toContain('SECRET');
  });

  it('keeps BIS and FRED data when the calendar cannot be read', async () => {
    const d = deps({ loadCalendarEvents: vi.fn(async () => { throw new Error('permission denied'); }) });
    const res = await runMacroSync(d);
    expect(res.ok).toBe(true);
    expect(res.failures).toEqual(['calendar fallback: permission denied']);
  });

  it('runs without a FRED key: BIS and calendar values, and says why', async () => {
    const d = deps({ fetchObservations: null });
    const res = await runMacroSync(d);
    expect(res.ok).toBe(true);
    expect(res.failures).toEqual([NO_FRED_KEY]);
    expect(d.fetchBisCsv).toHaveBeenCalledTimes(8);
    expect(d.upsertRows).toHaveBeenCalledTimes(9);
    expect(d.recordStatus).toHaveBeenCalledWith({
      last_success_at: NOW.toISOString(),
      last_error: 'FRED_API_KEY not set',
      last_error_at: NOW.toISOString(),
    });
  });

  it('records a failure when nothing was written', async () => {
    const d = deps({
      fetchBisCsv: vi.fn(async () => { throw new Error('HTTP 500'); }),
      fetchObservations: null,
      loadCalendarEvents: vi.fn(async () => []),
    });
    const res = await runMacroSync(d);
    expect(res.ok).toBe(false);
    expect(res.failures).toHaveLength(9);
    const patch = d.recordStatus.mock.calls[0][0];
    expect(patch).not.toHaveProperty('last_success_at');
    expect(patch.last_error).toMatch(/^FRED_API_KEY not set; USD policy_rate \(D\.US\): HTTP 500; /);
  });

  it('never throws, even when the status write fails', async () => {
    const d = deps({ recordStatus: vi.fn(async () => { throw new Error('status down'); }) });
    const res = await runMacroSync(d);
    expect(res.failures).toEqual(['status: status down']);
  });
});

describe('postgrestInList', () => {
  it('quotes each value for a PostgREST in.(…) filter', () => {
    expect(postgrestInList(['fred:UNRATE'])).toBe('("fred:UNRATE")');
    expect(postgrestInList(['calendar:CPI y/y', 'bis:D.US'])).toBe('("calendar:CPI y/y","bis:D.US")');
    expect(postgrestInList(['a "b", (c)\\d'])).toBe('("a \\"b\\", (c)\\\\d")');
  });
});
