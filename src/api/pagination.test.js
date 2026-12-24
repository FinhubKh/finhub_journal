import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages } from './pagination.js';

function jsonRes(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

describe('fetchAllPages', () => {
  it('pages with Range headers until a short batch is returned', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonRes([{ id: 1 }, { id: 2 }]))
      .mockResolvedValueOnce(jsonRes([{ id: 3 }]));

    const rows = await fetchAllPages('https://example.test/rest/v1/items', {
      pageSize: 2,
      headers: { Prefer: 'count=exact' },
      fetchImpl,
      getHeaders: () => ({ Authorization: 'Bearer tok' }),
    });

    expect(rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1].headers).toEqual({
      Authorization: 'Bearer tok',
      Prefer: 'count=exact',
      Range: '0-1',
    });
    expect(fetchImpl.mock.calls[1][1].headers.Range).toBe('2-3');
  });

  it('stops cleanly on HTTP 416 after an exact page boundary', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonRes([{ id: 1 }, { id: 2 }]))
      .mockResolvedValueOnce(jsonRes({ message: 'Requested range not satisfiable' }, 416));

    const rows = await fetchAllPages('https://example.test/rest/v1/items', {
      pageSize: 2,
      fetchImpl,
      getHeaders: () => ({}),
    });

    expect(rows).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('returns [] on 404 when allow404 is true, and throws when allow404 is false', async () => {
    const fetch404 = vi.fn().mockResolvedValue(jsonRes({ message: 'Not found' }, 404));

    await expect(
      fetchAllPages('https://example.test/rest/v1/missing', {
        allow404: true,
        fetchImpl: fetch404,
        getHeaders: () => ({}),
      }),
    ).resolves.toEqual([]);

    await expect(
      fetchAllPages('https://example.test/rest/v1/missing', {
        allow404: false,
        fetchImpl: fetch404,
        getHeaders: () => ({}),
      }),
    ).rejects.toThrow('Not found');
  });

  it('surfaces responseError with errorFallback on failure', async () => {
    const fetch500 = vi.fn().mockResolvedValue(jsonRes('', 500));

    await expect(
      fetchAllPages('https://example.test/rest/v1/items', {
        errorFallback: 'Could not load backtest days.',
        fetchImpl: fetch500,
        getHeaders: () => ({}),
      }),
    ).rejects.toThrow('Could not load backtest days.');
  });
});
