/**
 * Market positioning data for the Macro page: CFTC Commitments of Traders, monthly price history for
 * seasonality, and retail sentiment (Fear & Greed, Binance long/short for crypto).
 * All sources are free and keyless. Requires a signed-in Supabase user; rate-limited per user.
 */

import { verifySupabaseUser } from './api-shared.mjs';

const CFTC_BASE = 'https://publicreporting.cftc.gov/resource';
const YAHOO_CHART = 'https://query2.finance.yahoo.com/v8/finance/chart';
const FNG_URL = 'https://api.alternative.me/fng/';
const BINANCE_LS = 'https://fapi.binance.com/futures/data/globalLongShortAccountRatio';

/** CFTC report layouts: commodities use the disaggregated report, financials the TFF report. */
export const CFTC_DATASETS = Object.freeze({
  disagg: '72hh-3qpy',
  tff: 'gpe5-46if',
});

/**
 * One row per market. `invert` means the futures contract is quoted USD-per-foreign-currency, so a
 * crowd long the future is short the usual pair (USD/JPY, USD/CAD, USD/CHF).
 */
export const POSITIONING_MARKETS = Object.freeze([
  { id: 'XAUUSD', code: '088691', dataset: 'disagg', yahoo: 'GC=F' },
  { id: 'XAGUSD', code: '084691', dataset: 'disagg', yahoo: 'SI=F' },
  { id: 'USOIL', code: '067651', dataset: 'disagg', yahoo: 'CL=F' },
  { id: 'EURUSD', code: '099741', dataset: 'tff', yahoo: 'EURUSD=X' },
  { id: 'GBPUSD', code: '096742', dataset: 'tff', yahoo: 'GBPUSD=X' },
  { id: 'USDJPY', code: '097741', dataset: 'tff', yahoo: 'JPY=X', invert: true },
  { id: 'AUDUSD', code: '232741', dataset: 'tff', yahoo: 'AUDUSD=X' },
  { id: 'NZDUSD', code: '112741', dataset: 'tff', yahoo: 'NZDUSD=X' },
  { id: 'USDCAD', code: '090741', dataset: 'tff', yahoo: 'CAD=X', invert: true },
  { id: 'USDCHF', code: '092741', dataset: 'tff', yahoo: 'CHF=X', invert: true },
  { id: 'DXY', code: '098662', dataset: 'tff', yahoo: 'DX-Y.NYB' },
  { id: 'NAS100', code: '209742', dataset: 'tff', yahoo: 'NQ=F' },
  { id: 'SPX500', code: '13874A', dataset: 'tff', yahoo: 'ES=F' },
  { id: 'US30', code: '124603', dataset: 'tff', yahoo: 'YM=F' },
  { id: 'BTCUSD', code: '133741', dataset: 'tff', yahoo: 'BTC-USD', binance: 'BTCUSDT' },
]);

export function findPositioningMarket(id) {
  return POSITIONING_MARKETS.find((m) => m.id === id) || null;
}

const WEEKS = 156; // three years of weekly reports

const num = (row, ...keys) => {
  for (const key of keys) {
    const v = row[key];
    if (v !== null && v !== undefined && v !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
};

const pair = (row, longKeys, shortKeys) => ({
  long: num(row, ...longKeys),
  short: num(row, ...shortKeys),
});

/** Turn one CFTC row into `{ date, openInterest, groups }`. Group keys depend on the report layout. */
export function parseCftcRow(row, dataset) {
  const date = String(row?.report_date_as_yyyy_mm_dd || '').slice(0, 10);
  if (!date) return null;
  const groups =
    dataset === 'disagg'
      ? {
          managedMoney: pair(row, ['m_money_positions_long_all', 'm_money_positions_long'], ['m_money_positions_short_all', 'm_money_positions_short']),
          producers: pair(row, ['prod_merc_positions_long'], ['prod_merc_positions_short']),
          swapDealers: pair(row, ['swap_positions_long_all'], ['swap__positions_short_all', 'swap_positions_short_all']),
          otherReportable: pair(row, ['other_rept_positions_long'], ['other_rept_positions_short']),
          smallTraders: pair(row, ['nonrept_positions_long_all'], ['nonrept_positions_short_all']),
        }
      : {
          leveragedFunds: pair(row, ['lev_money_positions_long', 'lev_money_positions_long_all'], ['lev_money_positions_short', 'lev_money_positions_short_all']),
          assetManagers: pair(row, ['asset_mgr_positions_long', 'asset_mgr_positions_long_all'], ['asset_mgr_positions_short', 'asset_mgr_positions_short_all']),
          dealers: pair(row, ['dealer_positions_long_all'], ['dealer_positions_short_all']),
          otherReportable: pair(row, ['other_rept_positions_long'], ['other_rept_positions_short']),
          smallTraders: pair(row, ['nonrept_positions_long_all'], ['nonrept_positions_short_all']),
        };
  return { date, openInterest: num(row, 'open_interest_all', 'open_interest'), groups };
}

const cache = new Map();
function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value);
  return load().then((value) => {
    cache.set(key, { at: Date.now(), value });
    return value;
  });
}

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; FinHubJournal/1.0)', Accept: 'application/json' };

export async function fetchCftc(market, fetchImpl = fetch) {
  const url =
    `${CFTC_BASE}/${CFTC_DATASETS[market.dataset]}.json?$limit=${WEEKS}` +
    `&$order=${encodeURIComponent('report_date_as_yyyy_mm_dd DESC')}` +
    `&cftc_contract_market_code=${encodeURIComponent(market.code)}`;
  const res = await fetchImpl(url, { headers: UA });
  if (!res.ok) return { status: 502, body: { error: `CFTC request failed (${res.status})` } };
  const raw = await res.json();
  const rows = (Array.isArray(raw) ? raw : []).map((r) => parseCftcRow(r, market.dataset)).filter(Boolean);
  if (rows.length === 0) return { status: 502, body: { error: 'No CFTC data for this market' } };
  return {
    status: 200,
    body: {
      market: market.id,
      report: market.dataset === 'disagg' ? 'disaggregated' : 'tff',
      invert: Boolean(market.invert),
      marketName: String(raw[0]?.market_and_exchange_names || ''),
      rows, // newest first
    },
  };
}

/** Monthly closes (oldest first) with the still-open current month dropped. */
export async function fetchMonthly(market, fetchImpl = fetch, now = new Date()) {
  const url = `${YAHOO_CHART}/${encodeURIComponent(market.yahoo)}?interval=1mo&range=25y`;
  const res = await fetchImpl(url, { headers: UA });
  if (!res.ok) return { status: 502, body: { error: `Price history failed (${res.status})` } };
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const ts = result?.timestamp;
  const close = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(ts) || !Array.isArray(close)) {
    return { status: 502, body: { error: json?.chart?.error?.description || 'No price history' } };
  }
  const thisMonth = `${now.getUTCFullYear()}-${now.getUTCMonth()}`;
  // Yahoo stamps a monthly bar at local midnight on the 1st, which is the last day of the previous month in UTC
  // for exchanges west of Greenwich. Half a day of slack lands it back in the right month.
  const byMonth = new Map();
  for (let i = 0; i < ts.length; i += 1) {
    const c = Number(close[i]);
    if (close[i] == null || !Number.isFinite(c) || c <= 0) continue;
    const d = new Date((Number(ts[i]) + 12 * 3600) * 1000);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
    if (key === thisMonth) continue; // the open month is not a finished return
    byMonth.set(key, { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, close: c });
  }
  const months = [...byMonth.values()].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
  return { status: 200, body: { market: market.id, months } };
}

/** Fear & Greed plus, for crypto, the Binance global long/short account ratio (may be region-blocked). */
export async function fetchSentiment(market, fetchImpl = fetch) {
  const [fng, ls] = await Promise.all([
    fetchImpl(`${FNG_URL}?limit=30`, { headers: UA })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    market.binance
      ? fetchImpl(`${BINANCE_LS}?symbol=${market.binance}&period=1h&limit=1`, { headers: UA })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const fngRows = Array.isArray(fng?.data) ? fng.data : [];
  const fearGreed = fngRows.length
    ? {
        value: Number(fngRows[0].value),
        label: String(fngRows[0].value_classification || ''),
        history: fngRows
          .map((r) => ({ ts: Number(r.timestamp) * 1000, value: Number(r.value) }))
          .filter((r) => Number.isFinite(r.value))
          .reverse(),
      }
    : null;

  const lsRow = Array.isArray(ls) ? ls[0] : null;
  const longPct = lsRow ? Number(lsRow.longAccount) * 100 : null;
  const crypto = Number.isFinite(longPct)
    ? { longPct, shortPct: 100 - longPct, ratio: Number(lsRow.longShortRatio), ts: Number(lsRow.timestamp) }
    : null;

  return { status: 200, body: { market: market.id, fearGreed, crypto } };
}

const KINDS = {
  cftc: { ttl: 6 * 3600_000, run: fetchCftc },
  seasonality: { ttl: 12 * 3600_000, run: fetchMonthly },
  sentiment: { ttl: 10 * 60_000, run: fetchSentiment },
};

const rateBuckets = new Map();
const RATE_LIMIT = 240;
const RATE_WINDOW_MS = 60 * 60 * 1000;

function checkRateLimit(userId) {
  const now = Date.now();
  const arr = (rateBuckets.get(userId) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_LIMIT) {
    rateBuckets.set(userId, arr);
    return false;
  }
  arr.push(now);
  rateBuckets.set(userId, arr);
  return true;
}

function bearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export function getPositioningDepsFromEnv(env = process.env) {
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '',
  };
}

/** GET ?kind=cftc|seasonality|sentiment&market=XAUUSD (auth required). */
export async function handlePositioning(req, deps = {}) {
  const env = getPositioningDepsFromEnv();
  const supabaseUrl = deps.supabaseUrl || env.supabaseUrl;
  const anonKey = deps.anonKey || env.anonKey;
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Positioning service is not configured' } };
  }

  const auth = await verifySupabaseUser({ supabaseUrl, anonKey, accessToken: bearerToken(req) });
  if (!auth.ok) return { status: auth.status, body: { error: auth.error } };
  if (!checkRateLimit(auth.user.id)) {
    return { status: 429, body: { error: 'Too many requests. Try again later.' } };
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const kind = KINDS[url.searchParams.get('kind')];
  const market = findPositioningMarket(String(url.searchParams.get('market') || '').toUpperCase());
  if (!kind) return { status: 400, body: { error: 'Unknown data kind' } };
  if (!market) return { status: 400, body: { error: 'Unknown market' } };

  const fetchImpl = deps.fetch || fetch;
  const key = `${url.searchParams.get('kind')}:${market.id}`;
  const result = deps.fetch ? await kind.run(market, fetchImpl) : await cachedResult(key, kind, market, fetchImpl);
  return result;
}

async function cachedResult(key, kind, market, fetchImpl) {
  const value = await cached(key, kind.ttl, async () => kind.run(market, fetchImpl));
  // Do not keep failures around: let the next request retry.
  if (value.status !== 200) cache.delete(key);
  return value;
}
