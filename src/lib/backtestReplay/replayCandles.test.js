import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearReplayCandleCache,
  findStartBarIndex,
  fromDateTimeLocalValue,
  loadMoreReplayFutureBars,
  loadReplayWindow,
  mergeCandles,
  toDateTimeLocalValue,
} from './replayCandles.js';

beforeEach(() => {
  clearReplayCandleCache();
});

function genCandles(startTs, count, stepMs = 900_000, base = 2650) {
  return Array.from({ length: count }, (_, i) => ({
    timestamp: startTs + i * stepMs,
    open: base + i * 0.1,
    high: base + i * 0.1 + 1,
    low: base + i * 0.1 - 1,
    close: base + i * 0.1 + 0.5,
    volume: 100,
  }));
}

describe('replayCandles helpers', () => {
  it('merges, deduplicates, and sorts candle arrays chronologically', () => {
    const a = genCandles(1000, 3, 1000);
    const b = genCandles(2000, 3, 1000);
    const merged = mergeCandles(b, a);
    expect(merged.map((c) => c.timestamp)).toEqual([1000, 2000, 3000, 4000]);
  });

  it('finds the candle index at or immediately before targetTs', () => {
    const bars = genCandles(10_000, 5, 1000); // 10k, 11k, 12k, 13k, 14k
    expect(findStartBarIndex(bars, 12_000)).toBe(2);
    expect(findStartBarIndex(bars, 12_500)).toBe(2);
    expect(findStartBarIndex(bars, 5_000)).toBe(0);
    expect(findStartBarIndex(bars, 99_000)).toBe(4);
  });

  it('round-trips datetime-local values cleanly', () => {
    const ts = new Date(2026, 4, 15, 9, 30, 0, 0).getTime();
    const str = toDateTimeLocalValue(ts);
    expect(str).toBe('2026-05-15T09:30');
    expect(fromDateTimeLocalValue(str)).toBe(ts);
  });

  it('loads Binance warmup + future candles anchored on startTs', async () => {
    const startTs = Date.UTC(2026, 5, 10, 12, 0);
    const tfMs = 900_000;
    const warmup = genCandles(startTs - 5 * tfMs, 5, tfMs, 95000);
    const future = genCandles(startTs, 6, tfMs, 95010);

    const fetchImpl = vi.fn(async (url) => {
      const u = new URL(url);
      const rows = u.searchParams.has('endTime') ? warmup : future;
      return {
        ok: true,
        async json() {
          return rows.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume)]);
        },
      };
    });

    const res = await loadReplayWindow({
      symbolId: 'BTCUSDT',
      tfId: '15m',
      startTs,
      warmupCount: 5,
      futureCount: 5,
      nowMs: startTs + 30 * 86_400_000,
      fetchImpl,
    });
    expect(res.ok).toBe(true);
    expect(res.bars).toHaveLength(11);
    expect(res.startIndex).toBe(5);
    expect(res.bars[res.startIndex].timestamp).toBe(startTs);
    expect(res.hasMoreFuture).toBe(true);
  });

  it('loads Relay warmup + future candles and reports no_data cleanly when feed returns empty', async () => {
    const startTs = Date.UTC(2026, 5, 10, 12, 0);
    const tfMs = 900_000;
    const warmup = genCandles(startTs - 4 * tfMs, 5, tfMs, 2650);
    const future = genCandles(startTs + tfMs, 10, tfMs, 2655);

    const fetchImpl = vi.fn(async (url) => {
      const u = new URL(url);
      const beforeTs = Number(u.searchParams.get('beforeTs'));
      const candles = beforeTs <= startTs + tfMs ? warmup : future;
      return {
        ok: true,
        async json() {
          return { candles };
        },
      };
    });

    const res = await loadReplayWindow({
      symbolId: 'XAUUSD',
      tfId: '15m',
      startTs,
      warmupCount: 5,
      futureCount: 10,
      nowMs: startTs + 30 * 86_400_000,
      fetchImpl,
    });
    expect(res.ok).toBe(true);
    expect(res.bars).toHaveLength(15);
    expect(res.bars[res.startIndex].timestamp).toBe(startTs);

    const emptyFetch = vi.fn(async () => ({ ok: true, async json() { return { candles: [] }; } }));
    const empty = await loadReplayWindow({
      symbolId: 'XAUUSD',
      tfId: '5m',
      startTs: Date.UTC(2020, 0, 1),
      nowMs: Date.UTC(2026, 11, 1),
      fetchImpl: emptyFetch,
    });
    expect(empty.ok).toBe(false);
    expect(empty.reason).toBe('no_data');
  });

  it('loads additional future bars cleanly for long replay runs', async () => {
    const afterTs = Date.UTC(2026, 5, 10, 12, 0);
    const tfMs = 900_000;
    const more = genCandles(afterTs + tfMs, 4, tfMs, 96000);
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      async json() {
        return more.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume)]);
      },
    }));
    const res = await loadMoreReplayFutureBars({
      symbolId: 'BTCUSDT',
      tfId: '15m',
      afterTs,
      count: 4,
      nowMs: afterTs + 86_400_000,
      fetchImpl,
    });
    expect(res.bars).toHaveLength(4);
    expect(res.bars[0].timestamp).toBe(afterTs + tfMs);
    expect(res.hasMoreFuture).toBe(true);
  });

  it('serves repeated window requests from the in-memory LRU candle cache with zero network calls', async () => {
    const startTs = Date.UTC(2026, 5, 10, 12, 0);
    const tfMs = 900_000;
    const warmup = genCandles(startTs - 80 * tfMs, 80, tfMs, 95000);
    const future = genCandles(startTs, 220, tfMs, 95100);

    const fetchImpl = vi.fn(async (url) => {
      const u = new URL(url);
      const rows = u.searchParams.has('endTime') ? warmup : future;
      return {
        ok: true,
        async json() {
          return rows.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume)]);
        },
      };
    });

    const first = await loadReplayWindow({
      symbolId: 'BTCUSDT',
      tfId: '15m',
      startTs,
      warmupCount: 80,
      futureCount: 200,
      nowMs: startTs + 30 * 86_400_000,
      fetchImpl,
    });
    expect(first.ok).toBe(true);
    expect(first.fromCache).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const second = await loadReplayWindow({
      symbolId: 'BTCUSDT',
      tfId: '15m',
      startTs: startTs + 5 * tfMs,
      warmupCount: 80,
      futureCount: 200,
      nowMs: startTs + 30 * 86_400_000,
      fetchImpl,
    });
    expect(second.ok).toBe(true);
    expect(second.fromCache).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2); // Zero extra network calls!
  });
});
