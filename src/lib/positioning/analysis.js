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
  'crowded-long': 'Far more bullish than usual',
  'leaning-long': 'More bullish than usual',
  balanced: 'About normal for them',
  'leaning-short': 'Less bullish than usual',
  'crowded-short': 'Far less bullish than usual',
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

/** How a long share reads in everyday words. */
export function leanWords(longPct) {
  if (!finite(longPct)) return { text: 'No data', side: 'none' };
  if (longPct >= 70) return { text: 'Mostly betting on a rise', side: 'up' };
  if (longPct >= 57) return { text: 'Leaning toward a rise', side: 'up' };
  if (longPct > 43) return { text: 'Split evenly', side: 'even' };
  if (longPct > 30) return { text: 'Leaning toward a fall', side: 'down' };
  return { text: 'Mostly betting on a fall', side: 'down' };
}

const rangeWords = (pct) => {
  if (!finite(pct)) return null;
  const p = Math.round(pct);
  if (pct >= 80) return `Compared with their own last 3 years, that is far more bullish than usual (they were less bullish in ${p}% of weeks).`;
  if (pct >= 60) return `Compared with their own last 3 years, that is more bullish than usual (less bullish in ${p}% of weeks).`;
  if (pct > 40) return 'Compared with their own last 3 years, that is about normal for them.';
  if (pct >= 20) return `Compared with their own last 3 years, that is less bullish than usual (more bullish in ${100 - p}% of weeks).`;
  return `Compared with their own last 3 years, that is far less bullish than usual (more bullish in ${100 - p}% of weeks).`;
};

/**
 * Short sentences a non-expert can read. `inverted` flips the story for contracts that move opposite
 * to the pair (the sentences then describe the pair, not the futures contract).
 */
export function plainSummary(analysis, { inverted = false, pair = '' } = {}) {
  if (!analysis) return [];
  const lines = [];
  const lead = analysis.lead;
  const flip = (v) => (inverted && finite(v) ? -v : v);
  const longPct = inverted && finite(lead.longPct) ? 100 - lead.longPct : lead.longPct;
  const who = lead.label.replace(/\s*\(.*\)/, '');
  const lean = leanWords(longPct);
  if (lean.side !== 'none') {
    lines.push(`${who} are ${lean.text.charAt(0).toLowerCase()}${lean.text.slice(1)}${pair ? ` on ${pair}` : ''}: ${Math.round(longPct)}% of their positions bet on a rise.`);
  }
  const ch = flip(lead.change1w);
  if (finite(ch) && ch !== 0) {
    lines.push(`Last week they became ${ch > 0 ? 'more bullish' : 'more bearish'} (net ${ch > 0 ? '+' : '-'}${Math.abs(Math.round(ch)).toLocaleString('en-US')} contracts).`);
  }
  const range = rangeWords(inverted && finite(lead.percentile) ? 100 - lead.percentile : lead.percentile);
  if (range) lines.push(range);
  const small = analysis.groups.find((g) => g.key === 'smallTraders');
  const smallPct = small && finite(small.longPct) ? (inverted ? 100 - small.longPct : small.longPct) : null;
  if (finite(smallPct)) {
    lines.push(`Small traders are ${leanWords(smallPct).text.charAt(0).toLowerCase()}${leanWords(smallPct).text.slice(1)} (${Math.round(smallPct)}% long).`);
  }
  return lines;
}
