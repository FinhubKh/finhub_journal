/** Pure maths for the Positioning tabs. Inputs come from /v1/market/positioning. */

import { REPORT_GROUPS } from './markets.js';

const finite = (n) => typeof n === 'number' && Number.isFinite(n);

export function netOf(g) {
  return g && finite(g.long) && finite(g.short) ? g.long - g.short : null;
}

/** Share of long contracts among long + short (0-100), or null. */
export function longShare(g) {
  if (!g || !finite(g.long) || !finite(g.short)) return null;
  const total = g.long + g.short;
  return total > 0 ? (g.long / total) * 100 : null;
}

/** Percent of history at or below `value` (0-100). Needs at least `min` points. */
export function percentileRank(value, history, min = 26) {
  const pts = history.filter(finite);
  if (!finite(value) || pts.length < min) return null;
  const below = pts.filter((v) => v <= value).length;
  return (below / pts.length) * 100;
}

export function crowdingRegime(pct) {
  if (!finite(pct)) return 'unavailable';
  if (pct >= 80) return 'crowded-long';
  if (pct >= 60) return 'leaning-long';
  if (pct > 40) return 'balanced';
  if (pct >= 20) return 'leaning-short';
  return 'crowded-short';
}

export const REGIME_TEXT = Object.freeze({
  'crowded-long': 'Near its most-long levels',
  'leaning-long': 'Leaning long versus its history',
  balanced: 'Mid-range',
  'leaning-short': 'Leaning short versus its history',
  'crowded-short': 'Near its most-short levels',
  unavailable: 'Not enough history',
});

/** Wording for how one-sided a group's long/short split is (retail view). */
export const CROWD_TEXT = Object.freeze({
  'crowded-long': 'Crowded long',
  'leaning-long': 'Leaning long',
  balanced: 'Balanced',
  'leaning-short': 'Leaning short',
  'crowded-short': 'Crowded short',
});

/**
 * Per-group summary of the latest report. `rows` are newest first (as served).
 * Changes are net-position moves vs the report 1 and 4 weeks earlier.
 */
export function analyzeCftc(rows, report) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const defs = REPORT_GROUPS[report] || REPORT_GROUPS.tff;
  const latest = rows[0];
  const groups = defs.map((def) => {
    const series = rows.map((r) => netOf(r.groups?.[def.key]));
    const g = latest.groups?.[def.key];
    const net = series[0];
    const at = (i) => (finite(series[i]) ? series[i] : null);
    const change = (i) => (finite(net) && at(i) !== null ? net - at(i) : null);
    const percentile = percentileRank(net, series);
    return {
      ...def,
      long: g?.long ?? null,
      short: g?.short ?? null,
      net,
      longPct: longShare(g),
      change1w: change(1),
      change4w: change(4),
      percentile,
      regime: crowdingRegime(percentile),
      // Oldest first, for the chart.
      history: series.map((v, i) => ({ date: rows[i].date, net: v })).reverse(),
    };
  });
  return {
    date: latest.date,
    openInterest: latest.openInterest,
    weeks: rows.length,
    groups,
    lead: groups.find((g) => g.lead) || groups[0],
  };
}

/** Days since an ISO date, rounded down. */
export function daysSince(isoDate, now = Date.now()) {
  const t = Date.parse(`${isoDate}T00:00:00Z`);
  return Number.isFinite(t) ? Math.floor((now - t) / 86400000) : null;
}

/**
 * Contrarian read of small traders: a crowd tends to be wrong at extremes.
 * `inverted` flips the pair view for contracts quoted USD-per-currency.
 */
export function retailBias(analysis, { inverted = false } = {}) {
  const small = analysis?.groups.find((g) => g.key === 'smallTraders');
  if (!small || !finite(small.longPct)) return null;
  const pct = inverted ? 100 - small.longPct : small.longPct;
  let crowd = 'balanced';
  if (pct >= 65) crowd = 'crowded-long';
  else if (pct >= 55) crowd = 'leaning-long';
  else if (pct <= 35) crowd = 'crowded-short';
  else if (pct <= 45) crowd = 'leaning-short';
  const contrarian = crowd === 'crowded-long' ? 'bearish' : crowd === 'crowded-short' ? 'bullish' : 'neutral';
  return { longPct: pct, shortPct: 100 - pct, crowd, contrarian, net: small.net, percentile: small.percentile };
}

/** Fear & Greed value → text band (matches alternative.me). */
export function fearGreedBand(value) {
  if (!finite(value)) return 'unavailable';
  if (value < 25) return 'Extreme fear';
  if (value < 45) return 'Fear';
  if (value <= 55) return 'Neutral';
  if (value <= 75) return 'Greed';
  return 'Extreme greed';
}

/**
 * Month-of-year statistics from consecutive monthly closes (oldest first).
 * A return only counts when the previous calendar month is present, so gaps never inflate it.
 */
export function seasonality(months) {
  const buckets = Array.from({ length: 12 }, () => []);
  for (let i = 1; i < (months || []).length; i += 1) {
    const prev = months[i - 1];
    const cur = months[i];
    const consecutive = cur.year * 12 + cur.month - (prev.year * 12 + prev.month) === 1;
    if (!consecutive || !(prev.close > 0)) continue;
    buckets[cur.month - 1].push({ year: cur.year, ret: (cur.close / prev.close - 1) * 100 });
  }
  return buckets.map((list, i) => {
    const rets = list.map((x) => x.ret);
    const n = rets.length;
    const sorted = [...rets].sort((a, b) => a - b);
    return {
      month: i + 1,
      n,
      avg: n ? rets.reduce((a, b) => a + b, 0) / n : null,
      median: n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : null,
      winRate: n ? (rets.filter((r) => r > 0).length / n) * 100 : null,
      best: n ? Math.max(...rets) : null,
      worst: n ? Math.min(...rets) : null,
      years: list,
    };
  });
}

/** Fewer than this many years in a month makes its average unreliable. */
export const MIN_RELIABLE_YEARS = 10;

export function formatPct(v, digits = 2) {
  if (!finite(v)) return '-';
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

export function formatInt(v) {
  return finite(v) ? Math.round(v).toLocaleString('en-US') : '-';
}

export function formatSigned(v) {
  if (!finite(v)) return '-';
  const n = Math.round(v);
  return `${n > 0 ? '+' : ''}${n.toLocaleString('en-US')}`;
}
