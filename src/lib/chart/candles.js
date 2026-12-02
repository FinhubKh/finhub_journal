import { chartSymbol, timeframe } from './markets.js';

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

/**
 * Candles for a symbol and timeframe, oldest first. `beforeTs` loads bars older than that
 * timestamp (scrolling back); without it, the latest bars.
 */
export async function fetchCandles(symbolId, tfId, { beforeTs = null, count = CANDLES_PER_REQUEST } = {}) {
  const sym = chartSymbol(symbolId);
  const tf = timeframe(tfId);
  const endTs = beforeTs != null ? beforeTs - tf.ms : Date.now();
  if (sym.provider === 'binance') {
    const rows = await fetchBinance(sym.id, tf.id, { limit: count, endTime: beforeTs != null ? endTs : null });
    return rows;
  }
  return sampleCandles(sym.id, tf.id, { endTs, count });
}
