import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCandleCache, fetchCandles } from './candles.js';
import { createLoadGeneration, loadHistoryPage, ReplayHistoryError, resolveReplayStart } from './chartHistory.js';
import { effectiveChartType, guardHandlers, hasOpenEscapeLayer, isReplayEngaged, shouldExitReplayOnEscape } from './replayGuards.js';

const H = 3_600_000;
const bars = (...hours) => hours.map((h) => ({ timestamp: h * H, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
const pager = (beforeTs) => Promise.resolve(bars(beforeTs / H - 2, beforeTs / H - 1));

describe('load generation', () => {
  it('invalidates earlier loads', () => {
    const gen = createLoadGeneration();
    const first = gen.next();
    expect(gen.isCurrent(first)).toBe(true);
    const second = gen.next();
    expect(gen.isCurrent(first)).toBe(false);
    expect(gen.current()).toBe(second);
  });
});

describe('loadHistoryPage', () => {
  const sleep = vi.fn(async () => {});
  beforeEach(() => sleep.mockClear());

  it('drops a page that arrives after a reset', async () => {
    const gen = createLoadGeneration();
    const token = gen.next();
    const res = await loadHistoryPage(async () => { gen.next(); return bars(1); }, { isCurrent: () => gen.isCurrent(token), sleep });
    expect(res.status).toBe('stale');
  });

  it('retries a transient failure with backoff', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(bars(1));
    expect(await loadHistoryPage(load, { delays: [10, 20], sleep })).toEqual({ status: 'ok', rows: bars(1) });
    expect(sleep.mock.calls).toEqual([[10]]);
  });

  it('gives up after bounded retries and a cooldown', async () => {
    const load = vi.fn().mockRejectedValue(new Error('down'));
    const res = await loadHistoryPage(load, { delays: [10, 20], cooldownMs: 50, sleep });
    expect(res.status).toBe('failed');
    expect(load).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[10], [20], [50]]);
  });

  it('stops retrying once stale', async () => {
    let current = true;
    const load = vi.fn().mockRejectedValue(new Error('down'));
    const res = await loadHistoryPage(load, { isCurrent: () => current, sleep: async () => { current = false; } });
    expect(res.status).toBe('stale');
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('resolveReplayStart', () => {
  const start = (opts) => resolveReplayStart({ bars: bars(100, 101), fetchOlder: pager, ...opts });

  it('uses loaded bars without fetching', async () => {
    const fetchOlder = vi.fn();
    expect((await start({ targetTs: 101 * H + 5, fetchOlder })).cursor).toBe(1);
    expect(fetchOlder).not.toHaveBeenCalled();
  });

  it('pages back to the requested time', async () => {
    const res = await start({ targetTs: 97 * H });
    expect(res.bars[res.cursor].timestamp).toBe(97 * H);
  });

  it('accepts a start within the same minute as the first bar', async () => {
    expect((await start({ targetTs: 100 * H - 30_000 })).cursor).toBe(0);
  });

  it('reports the page cap', async () => {
    const err = await start({ targetTs: 10 * H, maxPages: 2 }).catch((e) => e);
    expect(err).toBeInstanceOf(ReplayHistoryError);
    expect(err).toMatchObject({ reason: 'limit', earliestTs: 96 * H });
  });

  it('reports exhausted history', async () => {
    await expect(start({ targetTs: 10 * H, fetchOlder: async () => [] })).rejects.toMatchObject({ reason: 'exhausted' });
    await expect(start({ targetTs: 10 * H, fetchOlder: async () => bars(100) })).rejects.toMatchObject({ reason: 'exhausted' });
  });

  it('reports a failed page', async () => {
    await expect(start({ targetTs: 10 * H, fetchOlder: async () => { throw new Error('x'); } }))
      .rejects.toMatchObject({ reason: 'failed', earliestTs: 100 * H });
  });

  it('rounds the suggested time up to a whole minute', () => {
    expect(new ReplayHistoryError('limit', H + 1).earliestTs).toBe(H + 60_000);
  });

  it('returns null when empty or stale', async () => {
    expect(await start({ bars: [], targetTs: H })).toBeNull();
    expect(await start({ targetTs: H, isCurrent: () => false })).toBeNull();
  });
});

describe('fetchCandles relay errors', () => {
  beforeEach(() => clearCandleCache());
  afterEach(() => vi.unstubAllGlobals());

  it('stays empty by default and throws on request', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 502, json: async () => ({ error: 'relay down' }) })));
    const opts = { beforeTs: 1000 * H, count: 10 };
    const [quiet, loud] = await Promise.allSettled([
      fetchCandles('XAUUSD', '1h', opts),
      fetchCandles('XAUUSD', '1h', { ...opts, throwOnError: true }),
    ]);
    expect(quiet).toEqual({ status: 'fulfilled', value: [] });
    expect(loud.status).toBe('rejected');
    expect(loud.reason.message).toBe('relay down');
  });

  it('still returns [] for genuinely empty history', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ candles: [] }) })));
    expect(await fetchCandles('XAUUSD', '1h', { beforeTs: 1000 * H, count: 10, throwOnError: true })).toEqual([]);
  });
});

describe('replay guards', () => {
  it('ignores layers inside closed dialogs or hidden containers', () => {
    const layer = (closed, visible = true) => ({ closest: () => (closed ? {} : null), checkVisibility: () => visible });
    const doc = (...els) => ({ querySelectorAll: () => els });
    expect(hasOpenEscapeLayer(doc())).toBe(false);
    expect(hasOpenEscapeLayer(doc(layer(true), layer(false, false)))).toBe(false);
    expect(hasOpenEscapeLayer(doc(layer(true), layer(false)))).toBe(true);
  });

  it('treats selection and playback as replay', () => {
    expect(isReplayEngaged('select')).toBe(true);
    expect(isReplayEngaged('active')).toBe(true);
    expect(isReplayEngaged('live')).toBe(false);
    expect(isReplayEngaged(undefined)).toBe(false);
  });

  it('checks the guard at call time', () => {
    let phase = 'live';
    const onDragEnd = vi.fn(() => 'ok');
    const guarded = guardHandlers({ onDragEnd }, () => isReplayEngaged(phase));
    expect(guarded.onDragEnd(1)).toBe('ok');
    phase = 'select';
    expect(guarded.onDragEnd(2)).toBeUndefined();
    expect(onDragEnd.mock.calls).toEqual([[1]]);
  });

  it('falls back from footprint to candles in replay', () => {
    expect(effectiveChartType('footprint', 'live')).toBe('footprint');
    expect(effectiveChartType('footprint', 'active')).toBe('candle_solid');
    expect(effectiveChartType('line', 'active')).toBe('line');
  });

  it('exits on Escape only when nothing else is open', () => {
    expect(shouldExitReplayOnEscape({})).toBe(true);
    for (const key of ['drawing', 'menu', 'picker', 'note', 'dialog', 'fullscreen', 'handled', 'repeat']) {
      expect(shouldExitReplayOnEscape({ [key]: true })).toBe(false);
    }
  });
});
