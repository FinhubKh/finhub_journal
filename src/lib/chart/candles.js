import { chartSymbol, timeframe } from './markets.js';
import { chartRelayHttpBase } from './relay.js';

/** One chart candle: { timestamp (ms), open, high, low, close, volume }. */

/** Small seeded PRNG (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Deterministic random-walk candles used for symbols without a live feed yet. A bar's price
 * depends only on its own timestamp (not on the window asked for), so scrolling back loads bars
 * that join the ones already shown without a jump.
 */
export function sampleCandles(symbolId, tfId, { endTs, count }) {
  const sym = chartSymbol(symbolId);
  const tf = timeframe(tfId);
  const lastOpen = Math.floor(endTs / tf.ms) * tf.ms;
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const ts = lastOpen - i * tf.ms;
    out.push(sampleBar(sym, tf, ts));
  }
  return out;
}

function sampleBar(sym, tf, ts) {
  const slot = Math.floor(ts / tf.ms);
  const rand = rng(hash(`${sym.id}:${tf.id}`) ^ (slot * 2654435761));
  // Slow drift around the base price, a function of time only.
  const days = ts / 86_400_000;
  const trend = Math.sin(days / 9) * 0.02 + Math.sin(days / 2.3) * 0.006 + Math.sin(ts / (tf.ms * 37)) * 0.002;
  const open = sym.base * (1 + trend);
  const range = sym.base * sym.vol * Math.sqrt(tf.ms / 900_000 + 0.25);
  const close = open + (rand() - 0.5) * range * 1.6;
  const high = Math.max(open, close) + rand() * range * 0.6;
  const low = Math.min(open, close) - rand() * range * 0.6;
  const round = (v) => Number(v.toFixed(sym.decimals));
  return {
    timestamp: ts,
    open: round(open),
    high: round(high),
    low: round(low),
    close: round(close),
    volume: Math.round(200 + rand() * 1800),
  };
}

/** Binance kline rows -> candles. Row: [openTime, open, high, low, close, volume, ...]. */
export function parseBinanceKlines(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => Array.isArray(r) && r.length >= 6)
    .map((r) => ({
      timestamp: Number(r[0]),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    }))
    .filter((c) => [c.timestamp, c.open, c.high, c.low, c.close].every(Number.isFinite));
}

/** Binance WebSocket kline message -> candle, or null if malformed. */
export function parseBinanceWsKline(msg) {
  const k = msg?.k;
  if (!k) return null;
  const bar = {
    timestamp: Number(k.t),
    open: Number(k.o),
    high: Number(k.h),
    low: Number(k.l),
    close: Number(k.c),
    volume: Number(k.v || 0),
  };
  return [bar.timestamp, bar.open, bar.high, bar.low, bar.close].every(Number.isFinite) ? bar : null;
}

const BINANCE_HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];

/** URL of one Binance klines request: `limit` bars ending at or before `endTime` (ms, optional). */
export function binanceKlinesUrl(host, symbolId, tfId, { limit, endTime }) {
  const q = new URLSearchParams({ symbol: symbolId, interval: timeframe(tfId).binance, limit: String(limit) });
  if (endTime != null) q.set('endTime', String(endTime));
  return `${host}/api/v3/klines?${q.toString()}`;
}

async function fetchBinance(symbolId, tfId, { limit, endTime }) {
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const res = await fetch(binanceKlinesUrl(host, symbolId, tfId, { limit, endTime }));
      if (!res.ok) throw new Error(`Market data request failed (${res.status})`);
      return parseBinanceKlines(await res.json());
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('Market data request failed');
}

export const CANDLES_PER_REQUEST = 500;
/** Chart relay accepts up to 1000 bars per request. */
export const RELAY_MAX_CANDLES = 1000;

const LATEST_CACHE_MS = 12_000;
const OLDER_CACHE_MS = 5 * 60_000;
const MAX_CANDLE_CACHE = 48;
const candleCache = new Map();
const candleInflight = new Map();

export function clearCandleCache() {
  candleCache.clear();
  candleInflight.clear();
}

/** Older MT5 pages include the `beforeTs` bar, so ask for one extra and drop it. */
export function olderPageRequestCount(count = CANDLES_PER_REQUEST) {
  return Math.min(RELAY_MAX_CANDLES, Math.max(1, Number(count) || CANDLES_PER_REQUEST) + 1);
}

/** Keep only bars strictly older than `beforeTs`, capped to the page size. */
export function takeOlderCandles(rows, beforeTs, count = CANDLES_PER_REQUEST) {
  const cutoff = Number(beforeTs);
  const older = (rows || []).filter((c) => Number(c?.timestamp) < cutoff);
  return older.slice(-Math.max(1, Number(count) || CANDLES_PER_REQUEST));
}

/** A full page means the feed may still have older bars. */
export function hasMoreCandleHistory(rows, count = CANDLES_PER_REQUEST) {
  return Array.isArray(rows) && rows.length >= Math.max(1, Number(count) || CANDLES_PER_REQUEST);
}

function cacheGet(key, ttlMs) {
  const hit = candleCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > ttlMs) {
    candleCache.delete(key);
    return null;
  }
  candleCache.delete(key);
  candleCache.set(key, hit);
  return hit.rows;
}

function cacheSet(key, rows) {
  if (candleCache.has(key)) candleCache.delete(key);
  candleCache.set(key, { at: Date.now(), rows });
  while (candleCache.size > MAX_CANDLE_CACHE) {
    const oldest = candleCache.keys().next().value;
    candleCache.delete(oldest);
  }
}

function parseRelayCandles(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((c) => ({
      timestamp: Number(c.timestamp),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume || 0),
    }))
    .filter((c) => [c.timestamp, c.open, c.high, c.low, c.close].every(Number.isFinite));
}

async function fetchRelayCandles(symbolId, tfId, { count, beforeTs = null }) {
  const pageCount = beforeTs != null ? olderPageRequestCount(count) : count;
  const key = `relay:${symbolId}:${tfId}:${beforeTs ?? 'latest'}:${count}`;
  const ttl = beforeTs != null ? OLDER_CACHE_MS : LATEST_CACHE_MS;
  const cached = cacheGet(key, ttl);
  if (cached) return cached;
  const pending = candleInflight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const base = chartRelayHttpBase();
    const q = new URLSearchParams({
      symbol: symbolId,
      tf: tfId,
      count: String(pageCount),
    });
    if (beforeTs != null) q.set('beforeTs', String(beforeTs));
    const res = await fetch(`${base}/v1/candles?${q.toString()}`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Relay candles failed (${res.status})`);
    }
    const body = await res.json();
    let rows = parseRelayCandles(body?.candles);
    if (beforeTs != null) rows = takeOlderCandles(rows, beforeTs, count);
    cacheSet(key, rows);
    return rows;
  })();

  candleInflight.set(key, request);
  try {
    return await request;
  } finally {
    if (candleInflight.get(key) === request) candleInflight.delete(key);
  }
}

/**
 * Candles for a symbol and timeframe, oldest first. `beforeTs` loads bars older than that
 * timestamp (scrolling back); without it, the latest bars.
 * A failed older relay page resolves to [] unless `throwOnError` is set.
 */
export async function fetchCandles(symbolId, tfId, { beforeTs = null, count = CANDLES_PER_REQUEST, throwOnError = false } = {}) {
  const sym = chartSymbol(symbolId);
  const tf = timeframe(tfId);
  const endTs = beforeTs != null ? beforeTs - tf.ms : Date.now();
  if (sym.provider === 'binance') {
    const key = `binance:${sym.id}:${tf.id}:${beforeTs ?? 'latest'}:${count}`;
    const ttl = beforeTs != null ? OLDER_CACHE_MS : LATEST_CACHE_MS;
    const cached = cacheGet(key, ttl);
    if (cached) return cached;
    const pending = candleInflight.get(key);
    if (pending) return pending;
    const request = fetchBinance(sym.id, tf.id, { limit: count, endTime: beforeTs != null ? endTs : null })
      .then((rows) => {
        const page = beforeTs != null ? takeOlderCandles(rows, beforeTs, count) : rows;
        cacheSet(key, page);
        return page;
      });
    candleInflight.set(key, request);
    try {
      return await request;
    } finally {
      if (candleInflight.get(key) === request) candleInflight.delete(key);
    }
  }
  if (sym.provider === 'relay') {
    try {
      const rows = await fetchRelayCandles(sym.id, tf.id, { count, beforeTs });
      if (rows.length || beforeTs != null) return rows;
      return sampleCandles(sym.id, tf.id, { endTs, count });
    } catch (e) {
      // Older pages must stay empty on failure so sample bars never mix into live history.
      if (beforeTs != null) {
        if (throwOnError) throw e;
        return [];
      }
      return sampleCandles(sym.id, tf.id, { endTs, count });
    }
  }
  return sampleCandles(sym.id, tf.id, { endTs, count });
}

/** Roll a live tick into the current OHLC bar for klinecharts.updateData. */
export function candleFromTick(prev, price, ts, tfMs) {
  const barTs = Math.floor(ts / tfMs) * tfMs;
  if (prev && prev.timestamp === barTs) {
    return {
      timestamp: barTs,
      open: prev.open,
      high: Math.max(prev.high, price),
      low: Math.min(prev.low, price),
      close: price,
      volume: prev.volume || 0,
    };
  }
  return {
    timestamp: barTs,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 0,
  };
}
