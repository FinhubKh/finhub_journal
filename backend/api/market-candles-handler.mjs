/**
 * Free Yahoo Finance chart proxy for the Chart page (OHLC candles).
 * Unofficial; keep User-Agent polite and cache briefly.
 * Requires a signed-in Supabase user; rate-limited per user.
 */

import { verifySupabaseUser } from './api-shared.mjs';

const YAHOO_CHART = 'https://query2.finance.yahoo.com/v8/finance/chart';

/** FinHub symbol id → Yahoo ticker. */
export const YAHOO_SYMBOLS = Object.freeze({
  XAUUSD: 'GC=F',
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'USDJPY=X',
  NAS100: 'NQ=F',
  US30: 'YM=F',
});

const INTERVALS = new Set(['5m', '15m', '30m', '60m', '1d']);

const rateBuckets = new Map();
const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60 * 60 * 1000;

/** Yahoo range that keeps enough bars for each interval. */
export function rangeForInterval(interval) {
  if (interval === '5m') return '5d';
  if (interval === '15m' || interval === '30m') return '1mo';
  if (interval === '60m') return '3mo';
  return '2y';
}

export function resolveYahooTicker(symbolId) {
  return YAHOO_SYMBOLS[symbolId] || null;
}

function bearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function checkRateLimit(userId) {
  const key = `candles:${userId}`;
  const now = Date.now();
  const arr = (rateBuckets.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_LIMIT) {
    rateBuckets.set(key, arr);
    return false;
  }
  arr.push(now);
  rateBuckets.set(key, arr);
  return true;
}

function toBars(result) {
  const ts = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(ts) || !quote) return [];

  const bars = [];
  for (let i = 0; i < ts.length; i += 1) {
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    if ([open, high, low, close].some((v) => v == null || Number.isNaN(Number(v)))) continue;
    bars.push({
      timestamp: Number(ts[i]) * 1000,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(quote.volume?.[i]) || 0,
    });
  }
  return bars;
}

export async function fetchYahooCandles({ symbolId, interval = '15m', fetchImpl = fetch } = {}) {
  const ticker = resolveYahooTicker(symbolId);
  if (!ticker) {
    return { status: 400, body: { error: 'Unknown symbol' } };
  }
  if (!INTERVALS.has(interval)) {
    return { status: 400, body: { error: 'Unsupported interval' } };
  }

  const range = rangeForInterval(interval);
  const url = `${YAHOO_CHART}/${encodeURIComponent(ticker)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; FinHubJournal/1.0)',
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    return { status: 502, body: { error: `Yahoo chart failed (${res.status})` } };
  }

  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) {
    const msg = json?.chart?.error?.description || 'No chart data';
    return { status: 502, body: { error: msg } };
  }

  const bars = toBars(result);
  return {
    status: 200,
    body: {
      symbol: symbolId,
      yahoo: ticker,
      interval,
      range,
      bars,
    },
  };
}

export function getMarketCandlesDepsFromEnv(env = process.env) {
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '',
  };
}

/** Express/Vercel-style: GET ?symbol=XAUUSD&interval=15m (auth required). */
export async function handleMarketCandles(req, deps = {}) {
  const supabaseUrl = deps.supabaseUrl || getMarketCandlesDepsFromEnv().supabaseUrl;
  const anonKey = deps.anonKey || getMarketCandlesDepsFromEnv().anonKey;
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Market candles service is not configured' } };
  }

  const auth = await verifySupabaseUser({
    supabaseUrl,
    anonKey,
    accessToken: bearerToken(req),
  });
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }
  if (!checkRateLimit(auth.user.id)) {
    return { status: 429, body: { error: 'Too many candle requests. Try again later.' } };
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const symbolId = String(url.searchParams.get('symbol') || '').toUpperCase();
  const interval = String(url.searchParams.get('interval') || '15m');
  return fetchYahooCandles({ symbolId, interval, fetchImpl: deps.fetch || fetch });
}
