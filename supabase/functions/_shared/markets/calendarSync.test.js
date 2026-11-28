import { describe, expect, it, vi } from 'vitest';
import { runCalendarSync } from './calendarSync.js';
import { secretMatches } from './secret.js';
import { errorText, failurePatch, redactSecrets, successPatch } from './status.js';
import edgeCases from './fixtures/ff-edge-cases.json';

const NOW = new Date('2026-11-28T06:15:00.000Z');

function deps(overrides = {}) {
  return {
    fetchFeed: vi.fn(async () => edgeCases),
    replaceWeek: vi.fn(async () => ({ upserted: 12, deleted: 0 })),
    recordStatus: vi.fn(async () => {}),
    now: () => NOW,
    ...overrides,
  };
}

describe('runCalendarSync', () => {
  it('replaces the feed week and records success', async () => {
    const d = deps();
    const res = await runCalendarSync(d);
    expect(res).toEqual({ ok: true, weekStart: '2026-11-22', events: 12, result: { upserted: 12, deleted: 0 } });
    expect(d.replaceWeek).toHaveBeenCalledTimes(1);
    const [weekStart, events] = d.replaceWeek.mock.calls[0];
    expect(weekStart).toBe('2026-11-22');
    expect(events).toHaveLength(12);
    expect(events[0]).not.toHaveProperty('weekStart');
    expect(d.recordStatus).toHaveBeenCalledWith({
      last_success_at: '2026-11-28T06:15:00.000Z',
      last_error: null,
      last_error_at: null,
    });
  });

  it('changes nothing when the fetch fails', async () => {
    const d = deps({ fetchFeed: vi.fn(async () => { throw new Error('HTTP 429'); }) });
    const res = await runCalendarSync(d);
    expect(res).toEqual({ ok: false, error: 'HTTP 429' });
    expect(d.replaceWeek).not.toHaveBeenCalled();
    expect(d.recordStatus).toHaveBeenCalledWith({ last_error: 'HTTP 429', last_error_at: '2026-11-28T06:15:00.000Z' });
  });

  it('changes nothing when the feed format changed', async () => {
    const d = deps({ fetchFeed: vi.fn(async () => ({ events: [] })) });
    const res = await runCalendarSync(d);
    expect(res).toEqual({ ok: false, error: 'Feed is not a list of events' });
    expect(d.replaceWeek).not.toHaveBeenCalled();
  });

  it('records a database error', async () => {
    const d = deps({ replaceWeek: vi.fn(async () => { throw new Error('p_events must be a non-empty array'); }) });
    const res = await runCalendarSync(d);
    expect(res.ok).toBe(false);
    expect(d.recordStatus).toHaveBeenCalledWith(expect.objectContaining({ last_error: 'p_events must be a non-empty array' }));
  });

  it('still answers when the status table is unreachable', async () => {
    const d = deps({
      fetchFeed: vi.fn(async () => { throw new Error('timeout'); }),
      recordStatus: vi.fn(async () => { throw new Error('status down'); }),
    });
    await expect(runCalendarSync(d)).resolves.toEqual({ ok: false, error: 'timeout' });
  });
});

describe('status rows', () => {
  it('builds success and failure patches', () => {
    expect(successPatch(NOW)).toEqual({ last_success_at: NOW.toISOString(), last_error: null, last_error_at: null });
    expect(successPatch(NOW, '1 series failed')).toEqual({
      last_success_at: NOW.toISOString(),
      last_error: '1 series failed',
      last_error_at: NOW.toISOString(),
    });
    expect(failurePatch('down', NOW)).toEqual({ last_error: 'down', last_error_at: NOW.toISOString() });
  });

  it('never stores an API key', () => {
    const url = 'https://api.stlouisfed.org/fred/series/observations?series_id=UNRATE&api_key=abc123&file_type=json';
    expect(redactSecrets(`error sending request for url (${url})`)).toBe(
      'error sending request for url (https://api.stlouisfed.org/fred/series/observations?series_id=UNRATE&api_key=***&file_type=json)',
    );
    expect(errorText(new Error(`fetch failed: ${url}`))).not.toContain('abc123');
  });

  it('words any thrown value and caps the length', () => {
    expect(errorText('plain')).toBe('plain');
    expect(errorText(undefined)).toBe('Unknown error');
    expect(errorText(new Error('   '))).toBe('Unknown error');
    expect(errorText(new Error('x'.repeat(600)))).toHaveLength(500);
  });
});

describe('secretMatches', () => {
  it('accepts only the exact secret', () => {
    expect(secretMatches('s3cret-value', 's3cret-value')).toBe(true);
    expect(secretMatches('s3cret-valuX', 's3cret-value')).toBe(false);
    expect(secretMatches('short', 's3cret-value')).toBe(false);
    expect(secretMatches(null, 's3cret-value')).toBe(false);
  });

  it('refuses every call while the secret is unset', () => {
    expect(secretMatches('', '')).toBe(false);
    expect(secretMatches('anything', undefined)).toBe(false);
  });
});
