/**
 * Free Yahoo Finance chart proxy for the Chart & Technical Analysis pages (OHLC candles).
 * Unofficial; keep User-Agent polite and cache briefly.
 * Requires a signed-in Supabase user; rate-limited per user.
 */

import { verifySupabaseUser } from './api-shared.mjs';

const YAHOO_CHART = 'https://query2.finance.yahoo.com/v8/finance/chart';

/** FinHub symbol id → Yahoo ticker (metals, commodities, indices, major FX & crypto aliases). */
export const YAHOO_SYMBOLS = Object.freeze({
  // Metals & commodities
  XAUUSD: 'GC=F',
  GOLD: 'GC=F',
  XAGUSD: 'SI=F',
  SILVER: 'SI=F',
  XPTUSD: 'PL=F',
  PLATINUM: 'PL=F',
  XPDUSD: 'PA=F',
  PALLADIUM: 'PA=F',
  USOIL: 'CL=F',
  WTI: 'CL=F',
  WTIUSD: 'CL=F',
  XTIUSD: 'CL=F',
  CRUDEOIL: 'CL=F',
  UKOIL: 'BZ=F',
  BRENT: 'BZ=F',
  XBRUSD: 'BZ=F',
  NGAS: 'NG=F',
  NATGAS: 'NG=F',
  XNGUSD: 'NG=F',
  COPPER: 'HG=F',
  XCUUSD: 'HG=F',

  // Major FX (all 6-letter ISO pairs also resolve dynamically below)
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'USDJPY=X',
  USDCHF: 'USDCHF=X',
  AUDUSD: 'AUDUSD=X',
  NZDUSD: 'NZDUSD=X',
  USDCAD: 'USDCAD=X',

  // Indices & US Dollar Index
  DXY: 'DX-Y.NYB',
  USDX: 'DX-Y.NYB',
  NAS100: 'NQ=F',
  US100: 'NQ=F',
  USTEC: 'NQ=F',
  NDX: 'NQ=F',
  NASDAQ: 'NQ=F',
  US30: 'YM=F',
  DJ30: 'YM=F',
  DJI: 'YM=F',
  DOW: 'YM=F',
  SPX500: 'ES=F',
  US500: 'ES=F',
  SPX: 'ES=F',
  SP500: 'ES=F',
  US2000: 'RTY=F',
  RUT: 'RTY=F',
  RUSSELL: 'RTY=F',
  DE40: '^GDAXI',
  GER40: '^GDAXI',
  GER30: '^GDAXI',
  DAX: '^GDAXI',
  DAX40: '^GDAXI',
  UK100: '^FTSE',
  FTSE: '^FTSE',
  FTSE100: '^FTSE',
  FR40: '^FCHI',
  CAC40: '^FCHI',
  EU50: '^STOXX50E',
  STOXX50: '^STOXX50E',
  JP225: '^N225',
  JPN225: '^N225',
  NIKKEI: '^N225',
  HK50: '^HSI',
  HKG50: '^HSI',
  HSI: '^HSI',
  AU200: '^AXJO',
  AUS200: '^AXJO',
  ASX200: '^AXJO',
  VIX: '^VIX',
});

/** World ISO-4217 currency codes for automatic 6-letter Forex pair resolution (e.g. EURJPY → EURJPY=X). */
const ISO_CURRENCIES = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'NZD', 'CAD',
  'SGD', 'HKD', 'CNH', 'CNY', 'SEK', 'NOK', 'DKK', 'PLN',
  'CZK', 'HUF', 'TRY', 'ZAR', 'MXN', 'BRL', 'INR', 'KRW',
  'THB', 'MYR', 'IDR', 'PHP', 'TWD', 'VND', 'KHR', 'SAR',
  'AED', 'ILS', 'RUB', 'CLP', 'COP', 'PEN', 'ARS', 'RON',
  'BGN', 'ISK', 'QAR', 'KWD', 'NGN', 'EGP', 'PKR',
]);

/** Common crypto base tickers resolved to Yahoo `<BASE>-<QUOTE>` symbols. */
const CRYPTO_BASES = new Set([
  'BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'ADA', 'DOGE', 'AVAX', 'LINK', 'DOT',
  'LTC', 'BCH', 'MATIC', 'POL', 'UNI', 'ATOM', 'NEAR', 'SUI', 'APT', 'ARB',
  'OP', 'TON', 'TRX', 'SHIB', 'PEPE', 'XLM', 'HBAR', 'FIL', 'ICP', 'INJ',
  'TIA', 'SEI', 'WIF', 'RNDR', 'RENDER', 'FET', 'AAVE', 'MKR', 'ALGO', 'VET',
  'SAND', 'MANA', 'AXS', 'CRV', 'LDO', 'RUNE', 'FTM', 'ENA', 'ONDO', 'JUP',
  'PYTH', 'WLD', 'BONK', 'FLOKI', 'PENGU', 'HYPE', 'ZEC', 'XMR', 'ETC', 'EOS',
  'THETA', 'GALA', 'IMX', 'STX', 'GRT', 'KAVA', 'ZRO', 'PENDLE', 'PAXG', 'TAO',
]);

const CRYPTO_QUOTES = new Set(['USD', 'USDT', 'USDC', 'EUR', 'GBP', 'JPY', 'BTC', 'ETH']);

const INTERVALS = new Set(['5m', '15m', '30m', '60m', '1d']);
const RANGES = new Set(['5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y']);

/** Strict explicit Yahoo Finance ticker shapes (never matches plain ambiguous words like "NOPE"). */
const EXPLICIT_YAHOO_RE = /^(?:\^[A-Z0-9.\-]{1,12}|[A-Z0-9]{1,10}=[XF]|[A-Z0-9]{2,10}-[A-Z]{3,4}|[A-Z0-9]{1,8}\.[A-Z]{1,4})$/;
const DIRECT_TICKER_RE = /^[A-Z0-9^=.\-]{1,16}$/;

const rateBuckets = new Map();
const RATE_LIMIT = 180;
const RATE_WINDOW_MS = 60 * 60 * 1000;

const responseCache = new Map();
const CACHE_TTL_DAILY_MS = 10 * 60 * 1000;
const CACHE_TTL_INTRADAY_MS = 30 * 1000;
const CACHE_MAX_ENTRIES = 120;

/** Yahoo range that keeps enough bars for each interval. */
export function rangeForInterval(interval) {
  if (interval === '5m') return '5d';
  if (interval === '15m' || interval === '30m') return '1mo';
  if (interval === '60m') return '3mo';
  return '2y';
}

/**
 * Resolve a FinHub pair / symbol (or explicit Yahoo ticker) to its Yahoo Finance ticker.
 * Supports curated aliases, any 6-letter ISO forex pair (EUR/JPY, GBPNZD, USDTHB...),
 * crypto pairs (BTCUSD, SOLUSDT, ETH/USD...), and explicit Yahoo tickers (GC=F, ^GSPC, EURUSD=X).
 * When `allowDirectTicker` is true, also accepts validated stock/ETF tickers (e.g. AAPL, SPY).
 */
export function resolveYahooTicker(symbolId, { allowDirectTicker = false } = {}) {
  const clean = String(symbolId || '').trim().toUpperCase();
  if (!clean || clean.length > 24 || !/^[A-Z0-9^=.\-/_ ]+$/.test(clean)) return null;

  const compact = clean.replace(/[\s/_-]+/g, '');
  if (!compact) return null;

  if (YAHOO_SYMBOLS[compact]) return YAHOO_SYMBOLS[compact];

  // Explicit Yahoo Finance syntax (e.g. GC=F, EURUSD=X, BTC-USD, ^GSPC, DX-Y.NYB).
  if (EXPLICIT_YAHOO_RE.test(clean)) return clean;

  // Any 6-letter ISO currency pair (e.g. EURJPY, GBP/NZD, USD_THB, CHF-JPY).
  if (compact.length === 6) {
    const base = compact.slice(0, 3);
    const quote = compact.slice(3, 6);
    if (base !== quote && ISO_CURRENCIES.has(base) && ISO_CURRENCIES.has(quote)) {
      return `${base}${quote}=X`;
    }
  }

  // Crypto pairs ending in USDT / USDC (any coin ticker, e.g. BTCUSDT, SOLUSDT, TAOUSDT).
  const stableMatch = compact.match(/^([A-Z0-9]{2,10})(USDT|USDC)$/);
  if (stableMatch) {
    return `${stableMatch[1]}-USD`;
  }

  // Known crypto base + quote (e.g. BTCUSD, ETHUSD, SOLUSD, ETHBTC, BTCEUR).
  for (const quote of CRYPTO_QUOTES) {
    if (compact.endsWith(quote) && compact.length > quote.length) {
      const base = compact.slice(0, -quote.length);
      if (CRYPTO_BASES.has(base) && base !== quote) {
        const yQuote = quote === 'USDT' || quote === 'USDC' ? 'USD' : quote;
        return `${base}-${yQuote}`;
      }
    }
  }

  // Slash-separated crypto pair for unlisted bases (e.g. KAS/USD, HYPE/USD).
  const slashMatch = clean.match(/^([A-Z0-9]{2,10})\/(USD|USDT|USDC|EUR|GBP|JPY|BTC)$/);
  if (slashMatch) {
    const base = slashMatch[1];
    const quote = slashMatch[2] === 'USDT' || slashMatch[2] === 'USDC' ? 'USD' : slashMatch[2];
    if (base !== quote) return `${base}-${quote}`;
  }

  // Optional direct ticker passthrough for explicit custom searches (e.g. AAPL, NVDA, SPY).
  if (allowDirectTicker && DIRECT_TICKER_RE.test(clean) && !clean.includes('..')) {
    return clean;
  }

  return null;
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

function cacheGet(key, ttlMs) {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at >= ttlMs) {
    responseCache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { at: Date.now(), value });
}

export async function fetchYahooCandles({
  symbolId,
  interval = '15m',
  range: requestedRange = null,
  allowDirectTicker = false,
  fetchImpl = fetch,
  useCache = false,
} = {}) {
  const ticker = resolveYahooTicker(symbolId, { allowDirectTicker });
  if (!ticker) {
    return { status: 400, body: { error: `Unknown symbol "${symbolId || ''}"` } };
  }
  if (!INTERVALS.has(interval)) {
    return { status: 400, body: { error: 'Unsupported interval' } };
  }
  if (requestedRange && !RANGES.has(requestedRange)) {
    return { status: 400, body: { error: 'Unsupported range' } };
  }

  const range = requestedRange || rangeForInterval(interval);
  const cacheKey = `${ticker}:${interval}:${range}`;
  const ttlMs = interval === '1d' ? CACHE_TTL_DAILY_MS : CACHE_TTL_INTRADAY_MS;
  if (useCache) {
    const hit = cacheGet(cacheKey, ttlMs);
    if (hit) {
      return {
        status: 200,
        body: { ...hit, symbol: symbolId },
      };
    }
  }

  const url = `${YAHOO_CHART}/${encodeURIComponent(ticker)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; FinHubJournal/1.0)',
      Accept: 'application/json',
    },
  });

  if (res.status === 404) {
    return { status: 404, body: { error: `No market data found for "${symbolId}"` } };
  }
  if (!res.ok) {
    return { status: 502, body: { error: `Market data provider failed (${res.status})` } };
  }

  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) {
    const msg = json?.chart?.error?.description || `No chart data for "${symbolId}"`;
    return { status: 404, body: { error: msg } };
  }

  const bars = toBars(result);
  if (bars.length === 0) {
    return { status: 404, body: { error: `No OHLC bars returned for "${symbolId}"` } };
  }

  const meta = result?.meta || {};
  const payload = {
    symbol: symbolId,
    yahoo: ticker,
    interval,
    range,
    timezone: typeof meta.exchangeTimezoneName === 'string' ? meta.exchangeTimezoneName : null,
    currency: typeof meta.currency === 'string' ? meta.currency : null,
    shortName: typeof meta.shortName === 'string' ? meta.shortName : (typeof meta.longName === 'string' ? meta.longName : null),
    bars,
  };

  if (useCache) cacheSet(cacheKey, payload);

  return {
    status: 200,
    body: payload,
  };
}

export function getMarketCandlesDepsFromEnv(env = process.env) {
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || '',
  };
}

/** Express/Vercel-style: GET ?symbol=XAUUSD&interval=15m[&range=5y][&custom=1] (auth required). */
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
  const symbolId = String(url.searchParams.get('symbol') || '').trim().toUpperCase();
  const interval = String(url.searchParams.get('interval') || '15m');
  const rangeParam = url.searchParams.get('range');
  const allowDirectTicker = url.searchParams.get('custom') === '1';

  return fetchYahooCandles({
    symbolId,
    interval,
    range: rangeParam || null,
    allowDirectTicker,
    fetchImpl: deps.fetch || fetch,
    useCache: !deps.fetch,
  });
}
