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
    const prev = rows[1]?.groups?.[def.key];
    const delta = (a, b) => (finite(a) && finite(b) ? a - b : null);
    return {
      ...def,
      changeLong: delta(g?.long, prev?.long),
      changeShort: delta(g?.short, prev?.short),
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

const fmtN = (n) => Math.abs(Math.round(n)).toLocaleString('en-US');

/** A group's week from the pair's point of view: long and short changes swap for inverted contracts. */
function weekView(g, inverted) {
  const longCh = inverted ? g.changeShort : g.changeLong;
  const shortCh = inverted ? g.changeLong : g.changeShort;
  const netCh = inverted && finite(g.change1w) ? -g.change1w : g.change1w;
  return { longCh, shortCh, netCh };
}

/** "closed 9,117 long contracts and added 1,200 short contracts" (null when there is no change to report). */
export function weekMoves({ longCh, shortCh }) {
  const parts = [];
  if (finite(longCh) && longCh !== 0) parts.push(`${longCh < 0 ? 'closed' : 'opened'} ${fmtN(longCh)} ${longCh < 0 ? '' : 'new '}long contracts`);
  if (finite(shortCh) && shortCh !== 0) parts.push(`${shortCh > 0 ? 'added' : 'closed'} ${fmtN(shortCh)} short contracts`);
  return parts.length ? parts.join(' and ') : null;
}

/**
 * Weekly lean from the big groups (the ones that move the market): each group whose net position fell is a
 * seller this week, each whose net rose is a buyer. Two of three agreeing sets the lean.
 */
export function weeklyLean(analysis, { inverted = false } = {}) {
  const drivers = (analysis?.groups || []).filter((g) => g.driver);
  let buying = 0;
  let selling = 0;
  for (const g of drivers) {
    const { netCh } = weekView(g, inverted);
    if (!finite(netCh) || netCh === 0) continue;
    if (netCh > 0) buying += 1;
    else selling += 1;
  }
  const lean = buying >= 2 && buying > selling ? 'bullish' : selling >= 2 && selling > buying ? 'bearish' : 'mixed';
  return { lean, buying, selling, total: drivers.length };
}

/**
 * Short sentences a non-expert can read, in the order a trader reads the table: who moved, who hedged,
 * what the big groups add up to, then the small traders. `inverted` flips contracts that move opposite
 * to the pair, so the sentences describe the pair.
 */
export function plainSummary(analysis, { inverted = false, pair = '' } = {}) {
  if (!analysis) return [];
  const lines = [];
  const lead = analysis.lead;
  const longPct = inverted && finite(lead.longPct) ? 100 - lead.longPct : lead.longPct;
  const who = (g) => g.label.replace(/\s*\(.*\)/, '');
  const lean = leanWords(longPct);
  if (lean.side !== 'none') {
    lines.push(`${who(lead)} are ${lean.text.charAt(0).toLowerCase()}${lean.text.slice(1)}${pair ? ` on ${pair}` : ''}: ${Math.round(longPct)}% of their positions bet on a rise.`);
  }
  for (const g of analysis.groups.filter((x) => x.driver)) {
    const moves = weekMoves(weekView(g, inverted));
    if (moves) lines.push(`This week ${who(g).charAt(0).toLowerCase()}${who(g).slice(1)} ${moves}.`);
  }
  const { lean: weekly, buying, selling, total } = weeklyLean(analysis, { inverted });
  if (weekly === 'bearish') lines.push(`Reading: ${selling} of the ${total} big groups sold this week (net position fell), so the weekly lean is bearish.`);
  else if (weekly === 'bullish') lines.push(`Reading: ${buying} of the ${total} big groups bought this week (net position rose), so the weekly lean is bullish.`);
  else lines.push(`Reading: the ${total} big groups are not moving the same way this week, so there is no clear weekly lean.`);
  const range = rangeWords(inverted && finite(lead.percentile) ? 100 - lead.percentile : lead.percentile);
  if (range) lines.push(range);
  const small = analysis.groups.find((g) => g.key === 'smallTraders');
  const smallPct = small && finite(small.longPct) ? (inverted ? 100 - small.longPct : small.longPct) : null;
  if (finite(smallPct)) {
    lines.push(`Small traders (retail) still hold ${smallPct >= 50 ? 'more longs than shorts' : 'more shorts than longs'} (${Math.round(smallPct)}% long).`);
  }
  return lines;
}
