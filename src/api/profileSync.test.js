import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncProfileDisplayName } from './auth';

afterEach(() => vi.unstubAllGlobals());

function stubFetch(status, body) {
  const fn = vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body, clone() { return this; }, text: async () => JSON.stringify(body) });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('syncProfileDisplayName', () => {
  it('PATCHes the own profile row, never upserts', async () => {
    const fn = stubFetch(200, [{ id: 'u1' }]);
    await syncProfileDisplayName('u1', 'Kev');
    const [url, init] = fn.mock.calls[0];
    expect(url).toContain('/rest/v1/profiles?id=eq.u1');
    expect(url).not.toContain('on_conflict');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ display_name: 'Kev' });
  });
  it('throws when the server rejects it', async () => {
    stubFetch(403, { message: 'row-level security' });
    await expect(syncProfileDisplayName('u1', 'Kev')).rejects.toThrow(/403/);
  });
  it('throws when no row was updated', async () => {
    stubFetch(200, []);
    await expect(syncProfileDisplayName('u1', 'Kev')).rejects.toThrow(/not found/);
  });
});
