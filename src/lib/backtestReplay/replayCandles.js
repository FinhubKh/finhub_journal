/**
 * Historical candle window loader for Strategy Lab Manual Replay.
 * Fetches warmup context bars BEFORE any chosen start date/time plus future
 * replay bars AFTER it across Binance (crypto) and FinhubKH Chart Relay (FX/Metals/Indices).
 */

import { parseBinanceKlines } from '../chart/candles.js';
import { chartSymbol, timeframe } from '../chart/markets.js';
import { chartRelayHttpBase } from '../chart/relay.js';
import { subTimeframeCandidates } from './replayTicks.js';

const BINANCE_HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
const RELAY_MAX_COUNT = 950;
const BINANCE_MAX_COUNT = 1000;
const MAX_CACHE_KEYS = 24;
const MAX_BARS_PER_KEY = 5000;

/** Module-level LRU cache of merged historical candles keyed by `${symbolId}:${tfId}`. */
const candleCache = new Map();

export function clearReplayCandleCache() {
  candleCache.clear();
}

function cacheKey(symbolId, tfId) {
  return `${symbolId}:${tfId}`;
}

function readCache(symbolId, tfId) {
  const k = cacheKey(symbolId, tfId);
  const hit = candleCache.get(k);
  if (!hit) return null;
  // Refresh LRU recency
  candleCache.delete(k);
  candleCache.set(k, hit);
  return hit;
}

function writeCache(symbolId, tfId, incomingBars) {
  if (!Array.isArray(incomingBars) || !incomingBars.length) return;
  const k = cacheKey(symbolId, tfId);
  const prev = candleCache.get(k) || [];
  let merged = prev.length ? mergeCandles(prev, incomingBars) : incomingBars;
  if (merged.length > MAX_BARS_PER_KEY) {
    merged = merged.slice(-MAX_BARS_PER_KEY);
  }
  candleCache.delete(k);
  candleCache.set(k, merged);
  if (candleCache.size > MAX_CACHE_KEYS) {
    const oldest = candleCache.keys().next().value;
    if (oldest !== undefined) candleCache.delete(oldest);
  }
}

/** Check if cached candles cover a contiguous window around `startTs` with adequate warmup & future bars. */
function sliceFromCache(cached, startTs, tfMs, warmupCount, minFutureCount, nowMs) {
  if (!Array.isArray(cached) || cached.length < 20) return null;
  const firstTs = cached[0].timestamp;
  const lastTs = cached[cached.length - 1].timestamp;
  if (startTs < firstTs || startTs > lastTs) return null;

  const idx = findStartBarIndex(cached, startTs);
  // Ensure there isn't a huge uncached hole right at `startTs`
  const maxGap = Math.max(tfMs * 24, 5 * 86_400_000);
  if (Math.abs(startTs - cached[idx].timestamp) > maxGap) return null;

  const hasWarmup = idx >= Math.min(warmupCount, 60);
  const aheadCount = cached.length - 1 - idx;
  const nearNow = lastTs + tfMs * 4 >= nowMs;
  const hasFuture = aheadCount >= Math.min(minFutureCount, 180) || nearNow;
  if (!hasWarmup || !hasFuture) return null;

  const from = Math.max(0, idx - Math.max(warmupCount, 200));
  const bars = cached.slice(from);
  return {
    ok: true,
    bars,
    startIndex: idx - from,
    hasMoreFuture: lastTs + tfMs * 3 < nowMs,
    actualStartTs: bars[idx - from]?.timestamp ?? startTs,
    fromCache: true,
    notice: '',
  };
}

/** Deduplicate and sort OHLC candles ascending by timestamp. */
export function mergeCandles(...lists) {
  const byTs = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (!c) continue;
      const ts = Number(c.timestamp);
      const open = Number(c.open);
      const high = Number(c.high);
      const low = Number(c.low);
      const close = Number(c.close);
      if (![ts, open, high, low, close].every(Number.isFinite)) continue;
      byTs.set(ts, {
        timestamp: ts,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(Number(c.volume)) ? Number(c.volume) : 0,
      });
    }
  }
  return [...byTs.values()].sort((a, b) => a.timestamp - b.timestamp);
}

/** Index of the candle at or immediately before `targetTs` (clamped inside `[0, bars.length - 1]`). */
export function findStartBarIndex(bars, targetTs) {
  if (!Array.isArray(bars) || bars.length === 0) return 0;
  const ts = Number(targetTs);
  if (!Number.isFinite(ts)) return Math.max(0, bars.length - 1);
  let idx = 0;
  for (let i = 0; i < bars.length; i += 1) {
    if (bars[i].timestamp <= ts) idx = i;
    else break;
  }
  return idx;
}

/** Market open-time expansion factor (weekends + daily breaks for non-24/7 markets). */
function calendarExpansionFactor(provider, tfMs) {
  if (provider === 'binance') return 1.02;
  if (tfMs >= 86_400_000) return 1.48;
  return 1.55;
}

async function fetchBinanceRange(symbolId, tfId, { startTime = null, endTime = null, limit = 500 }, fetchImpl = fetch) {
  const tf = timeframe(tfId);
  const clampedLimit = Math.max(1, Math.min(BINANCE_MAX_COUNT, Math.floor(limit)));
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const q = new URLSearchParams({
        symbol: symbolId,
        interval: tf.binance,
        limit: String(clampedLimit),
      });
      if (startTime != null) q.set('startTime', String(Math.floor(startTime)));
      if (endTime != null) q.set('endTime', String(Math.floor(endTime)));
      const res = await fetchImpl(`${host}/api/v3/klines?${q.toString()}`);
      if (!res.ok) throw new Error(`Market data request failed (${res.status})`);
      return parseBinanceKlines(await res.json());
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Market data request failed');
}

async function fetchRelaySlice(symbolId, tfId, { count = 500, beforeTs = null }, fetchImpl = fetch) {
  const base = chartRelayHttpBase();
  const clampedCount = Math.max(1, Math.min(RELAY_MAX_COUNT, Math.floor(count)));
  const q = new URLSearchParams({
    symbol: symbolId,
    tf: tfId,
    count: String(clampedCount),
  });
  if (beforeTs != null) q.set('beforeTs', String(Math.floor(beforeTs)));
  const res = await fetchImpl(`${base}/v1/candles?${q.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Historical candles failed (${res.status})`);
  }
  const body = await res.json();
  const rows = Array.isArray(body?.candles) ? body.candles : [];
  return mergeCandles(rows);
}

/**
 * Fetch forward bars after `startTs` from a `beforeTs`-only relay endpoint by
 * estimating a future cutoff and stitching backwards if needed.
 */
async function fetchRelayForward(symbolId, tfId, startTs, futureCount, nowMs, fetchImpl = fetch) {
  const tf = timeframe(tfId);
  const factor = calendarExpansionFactor('relay', tf.ms);
  const want = Math.max(50, Math.min(RELAY_MAX_COUNT, futureCount));
  const estEnd = startTs + Math.round(want * tf.ms * factor);
  const atLiveEdge = estEnd >= nowMs;

  let collected = await fetchRelaySlice(
    symbolId,
    tfId,
    { count: Math.min(RELAY_MAX_COUNT, want + 120), beforeTs: atLiveEdge ? null : estEnd },
    fetchImpl,
  );

  // If the estimated window landed ahead of `startTs` (e.g. holidays/long weekend gap), walk back up to 3 hops.
  let hops = 0;
  while (collected.length > 0 && collected[0].timestamp > startTs + tf.ms * 4 && hops < 3) {
    const older = await fetchRelaySlice(
      symbolId,
      tfId,
      { count: Math.min(RELAY_MAX_COUNT, want), beforeTs: collected[0].timestamp },
      fetchImpl,
    );
    if (!older.length || older[0].timestamp >= collected[0].timestamp) break;
    collected = mergeCandles(older, collected);
    hops += 1;
  }

  return collected;
}

/**
 * Load a historical replay window anchored around `startTs`:
 * - ~`warmupCount` bars BEFORE `startTs` for chart structure & indicators
 * - ~`futureCount` bars AFTER `startTs` hidden for bar-by-bar replay
 */
export async function loadReplayWindow({
  symbolId,
  tfId,
  startTs,
  warmupCount = 200,
  futureCount = 700,
  nowMs = Date.now(),
  useCache = true,
  fetchImpl = fetch,
} = {}) {
  const sym = chartSymbol(symbolId);
  const tf = timeframe(tfId);
  const clampedStart = Math.min(Number(startTs) || (nowMs - 7 * 86_400_000), nowMs - tf.ms * 5);

  if (useCache) {
    const cached = readCache(sym.id, tf.id);
    const hit = sliceFromCache(cached, clampedStart, tf.ms, warmupCount, futureCount, nowMs);
    if (hit) return hit;
  }

  if (sym.provider === 'binance') {
    const [warmup, future] = await Promise.all([
      fetchBinanceRange(sym.id, tf.id, { endTime: clampedStart, limit: warmupCount }, fetchImpl),
      fetchBinanceRange(sym.id, tf.id, { startTime: clampedStart, limit: Math.min(BINANCE_MAX_COUNT, futureCount + 1) }, fetchImpl),
    ]);
    const bars = mergeCandles(warmup, future);
    if (!bars.length) {
      return {
        ok: false,
        reason: 'no_data',
        message: `No ${tf.label} historical candles found for ${sym.id} at that date.`,
        bars: [],
        startIndex: 0,
        hasMoreFuture: false,
      };
    }
    if (useCache) writeCache(sym.id, tf.id, bars);
    const startIndex = findStartBarIndex(bars, clampedStart);
    const lastTs = bars[bars.length - 1].timestamp;
    return {
      ok: true,
      bars,
      startIndex,
      hasMoreFuture: lastTs + tf.ms * 2 < nowMs,
      actualStartTs: bars[startIndex]?.timestamp ?? clampedStart,
      fromCache: false,
    };
  }

  // FinhubKH Chart Relay (XAUUSD, EURUSD, GBPUSD, USDJPY, NAS100, US30)
  const [warmup, future] = await Promise.all([
    fetchRelaySlice(sym.id, tf.id, { count: warmupCount, beforeTs: clampedStart + tf.ms }, fetchImpl),
    fetchRelayForward(sym.id, tf.id, clampedStart, futureCount, nowMs, fetchImpl),
  ]);

  const bars = mergeCandles(warmup, future);
  if (!bars.length) {
    return {
      ok: false,
      reason: 'no_data',
      message: `${sym.id} ${tf.label} history is not available that far back. Pick a more recent start date or switch to 15m / 1h / 1D.`,
      bars: [],
      startIndex: 0,
      hasMoreFuture: false,
    };
  }
  if (useCache) writeCache(sym.id, tf.id, bars);

  // Detect if the chosen date is far earlier than the earliest bar returned by the feed.
  const firstBarTs = bars[0].timestamp;
  const maxGapMs = Math.max(tf.ms * 24, 5 * 86_400_000);
  const shiftedToEarliest = clampedStart + maxGapMs < firstBarTs;
  const startIndex = shiftedToEarliest
    ? Math.min(Math.floor(bars.length * 0.25), Math.max(0, bars.length - 2))
    : findStartBarIndex(bars, clampedStart);
  const lastTs = bars[bars.length - 1].timestamp;

  return {
    ok: true,
    bars,
    startIndex,
    hasMoreFuture: lastTs + tf.ms * 3 < nowMs,
    actualStartTs: bars[startIndex]?.timestamp ?? clampedStart,
    fromCache: false,
    notice: shiftedToEarliest
      ? `${sym.id} ${tf.label} history starts around ${new Date(firstBarTs).toLocaleDateString()} — positioned at earliest available bars.`
      : '',
  };
}

/**
 * Load the next chunk of future bars after `afterTs` so a long replay session can continue smoothly.
 */
export async function loadMoreReplayFutureBars({
  symbolId,
  tfId,
  afterTs,
  count = 800,
  nowMs = Date.now(),
  useCache = true,
  fetchImpl = fetch,
} = {}) {
  const sym = chartSymbol(symbolId);
  const tf = timeframe(tfId);
  if (!Number.isFinite(afterTs) || afterTs + tf.ms >= nowMs) {
    return { bars: [], hasMoreFuture: false };
  }

  if (sym.provider === 'binance') {
    const rows = await fetchBinanceRange(
      sym.id,
      tf.id,
      { startTime: afterTs + tf.ms, limit: Math.min(BINANCE_MAX_COUNT, count) },
      fetchImpl,
    );
    const fresh = rows.filter((b) => b.timestamp > afterTs);
    if (useCache && fresh.length) writeCache(sym.id, tf.id, fresh);
    const lastTs = fresh.length ? fresh[fresh.length - 1].timestamp : afterTs;
    return {
      bars: fresh,
      hasMoreFuture: fresh.length > 0 && lastTs + tf.ms * 2 < nowMs,
    };
  }

  const rows = await fetchRelayForward(sym.id, tf.id, afterTs, count, nowMs, fetchImpl);
  const fresh = rows.filter((b) => b.timestamp > afterTs);
  if (useCache && fresh.length) writeCache(sym.id, tf.id, fresh);
  const lastTs = fresh.length ? fresh[fresh.length - 1].timestamp : afterTs;
  return {
    bars: fresh,
    hasMoreFuture: fresh.length > 0 && lastTs + tf.ms * 3 < nowMs,
  };
}

/**
 * Opportunistically load real lower-timeframe sub-candles covering `[fromTs, toTs]`
 * in the background so Live Tick mode follows true historical intrabar paths when available.
 * Never throws; returns `{ subTfId: null, bars: [] }` when unavailable.
 */
export async function loadSubCandlesWindow({
  symbolId,
  parentTfId,
  fromTs,
  toTs,
  nowMs = Date.now(),
  fetchImpl = fetch,
} = {}) {
  const candidates = subTimeframeCandidates(parentTfId);
  if (!candidates.length || !Number.isFinite(fromTs) || !Number.isFinite(toTs) || toTs <= fromTs) {
    return { subTfId: null, bars: [] };
  }
  const sym = chartSymbol(symbolId);

  for (const subTfId of candidates) {
    const subTf = timeframe(subTfId);
    const cached = readCache(sym.id, subTf.id);
    if (cached && cached.length) {
      const slice = cached.filter((b) => b.timestamp >= fromTs && b.timestamp <= toTs);
      if (slice.length >= 10) {
        return { subTfId: subTf.id, bars: slice };
      }
    }

    try {
      let rows = [];
      if (sym.provider === 'binance') {
        rows = await fetchBinanceRange(
          sym.id,
          subTf.id,
          { startTime: fromTs, endTime: Math.min(toTs, nowMs), limit: 900 },
          fetchImpl,
        );
      } else {
        const beforeTs = Math.min(toTs + subTf.ms * 2, nowMs);
        rows = await fetchRelaySlice(
          sym.id,
          subTf.id,
          { count: 900, beforeTs: beforeTs >= nowMs ? null : beforeTs },
          fetchImpl,
        );
      }
      if (rows.length) {
        writeCache(sym.id, subTf.id, rows);
        const inside = rows.filter((b) => b.timestamp >= fromTs && b.timestamp <= toTs);
        if (inside.length >= 6) {
          return { subTfId: subTf.id, bars: inside };
        }
      }
    } catch {
      /* try next sub-timeframe candidate */
    }
  }
  return { subTfId: null, bars: [] };
}

/** Format a Unix ms timestamp into the local `YYYY-MM-DDTHH:MM` string used by `<input type="datetime-local">`. */
export function toDateTimeLocalValue(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse a `datetime-local` input value back to Unix ms (or NaN if invalid). */
export function fromDateTimeLocalValue(value) {
  if (!value || typeof value !== 'string') return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : NaN;
}
