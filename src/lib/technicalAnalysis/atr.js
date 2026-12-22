/**
 * Daily ATR (Average True Range) calculation and calendar aggregation.
 * Pure functions — no React or browser globals — thoroughly unit-tested.
 *
 * Uses Wilder's RMA (Running Moving Average), matching TradingView `ta.atr(n)` and MT5 `iATR(n)`:
 *   TR[0]   = High[0] - Low[0]
 *   TR[i]   = max(High[i] - Low[i], |High[i] - Close[i-1]|, |Low[i] - Close[i-1]|)
 *   ATR[P-1] = mean(TR[0..P-1])
 *   ATR[i]   = (ATR[i-1] * (P - 1) + TR[i]) / P
 */

import { dateString, isWeekendDateString, mondayFirstIndex, weekRangeLabel } from '../calendarCells.js';

export const ATR_REGIMES = Object.freeze({
  low: { id: 'low', label: 'Quiet', range: '< P25' },
  normal: { id: 'normal', label: 'Normal', range: 'P25–P75' },
  high: { id: 'high', label: 'Elevated', range: 'P75–P90' },
  extreme: { id: 'extreme', label: 'Extreme', range: '≥ P90' },
});

const dateFormatterCache = new Map();

function formatterForZone(timeZone) {
  const tz = timeZone || 'UTC';
  if (!dateFormatterCache.has(tz)) {
    try {
      dateFormatterCache.set(tz, new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }));
    } catch {
      dateFormatterCache.set(tz, new Intl.DateTimeFormat('en-CA', {
        timeZone: 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }));
    }
  }
  return dateFormatterCache.get(tz);
}

/**
 * Convert a bar timestamp (ms) into its exchange calendar date 'YYYY-MM-DD'.
 * Uses the exchange timezone (e.g. 'Europe/London' for Yahoo FX, 'America/New_York' for COMEX/CME)
 * so DST shifts never move a bar onto the previous day.
 */
export function barDateInTimezone(timestampMs, timeZone = 'UTC') {
  if (!Number.isFinite(timestampMs)) return null;
  const formatted = formatterForZone(timeZone).format(new Date(timestampMs));
  return /^\d{4}-\d{2}-\d{2}$/.test(formatted) ? formatted : null;
}

/** Classify a 0–100 percentile into a 4-tier volatility regime. */
export function volatilityRegime(percentile) {
  if (!Number.isFinite(percentile)) return 'none';
  if (percentile >= 90) return 'extreme';
  if (percentile >= 75) return 'high';
  if (percentile >= 25) return 'normal';
  return 'low';
}

/**
 * Binary-search percentile rank (0–100) of `value` in a sorted ascending numeric array.
 * Returns null if `sorted` is empty or `value` is not finite.
 */
export function percentileRank(sorted, value) {
  if (!Array.isArray(sorted) || sorted.length === 0 || !Number.isFinite(value)) return null;
  if (sorted.length === 1) return 50;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  const below = lo;
  let upper = lo;
  while (upper < sorted.length && sorted[upper] === value) upper += 1;
  const equal = upper - lo;
  return ((below + 0.5 * equal) / sorted.length) * 100;
}

/**
 * Compute daily OHLC + True Range + Wilder ATR(period) + historical volatility regime
 * from raw daily candles.
 *
 * Returns:
 *   - `rows`: chronologically sorted daily entries with valid ATR
 *   - `dayMap`: `{ [YYYY-MM-DD]: row }`
 *   - `years`: sorted ascending array of years present in `rows`
 *   - `baselineAvg`: mean ATR across the loaded history (or last 252 trading days when available)
 *   - `hasWeekends`: whether the series includes Saturday/Sunday bars (e.g. crypto)
 *   - `latest`: newest daily row (or null)
 */
export function computeDailyAtrSeries(bars, { period = 14, timeZone = 'UTC' } = {}) {
  const p = Math.max(1, Math.min(100, Math.round(Number(period) || 14)));
  if (!Array.isArray(bars) || bars.length === 0) {
    return { rows: [], dayMap: {}, years: [], baselineAvg: null, hasWeekends: false, latest: null };
  }

  // Normalize, validate, sort chronologically, and deduplicate same calendar date (keep latest bar).
  const byDate = new Map();
  const sortedRaw = [...bars]
    .filter((b) => b && [b.timestamp, b.open, b.high, b.low, b.close].every((v) => Number.isFinite(Number(v))))
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));

  for (const b of sortedRaw) {
    const ts = Number(b.timestamp);
    const date = barDateInTimezone(ts, timeZone);
    if (!date) continue;
    const open = Number(b.open);
    const high = Number(b.high);
    const low = Number(b.low);
    const close = Number(b.close);
    if (high < low || close <= 0) continue;
    byDate.set(date, {
      date,
      timestamp: ts,
      open,
      high,
      low,
      close,
      volume: Number(b.volume) || 0,
    });
  }

  const daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (daily.length === 0) {
    return { rows: [], dayMap: {}, years: [], baselineAvg: null, hasWeekends: false, latest: null };
  }

  const rows = [];
  let sumTr = 0;
  let prevAtr = null;

  for (let i = 0; i < daily.length; i += 1) {
    const bar = daily[i];
    const prevClose = i > 0 ? daily[i - 1].close : null;
    const range = Math.max(0, bar.high - bar.low);
    const trueRange = prevClose != null
      ? Math.max(range, Math.abs(bar.high - prevClose), Math.abs(bar.low - prevClose))
      : range;

    let atr = null;
    if (i < p - 1) {
      sumTr += trueRange;
    } else if (i === p - 1) {
      sumTr += trueRange;
      atr = sumTr / p;
      prevAtr = atr;
    } else {
      atr = (prevAtr * (p - 1) + trueRange) / p;
      prevAtr = atr;
    }

    if (atr != null) {
      const atrPct = bar.close > 0 ? (atr / bar.close) * 100 : null;
      const rangePct = bar.close > 0 ? (range / bar.close) * 100 : null;
      const trPct = bar.close > 0 ? (trueRange / bar.close) * 100 : null;
      const change = bar.close - bar.open;
      const changePct = bar.open > 0 ? (change / bar.open) * 100 : null;
      const expansion = atr > 0 ? trueRange / atr : null;
      const rangeRatio = atr > 0 ? range / atr : null;

      rows.push({
        ...bar,
        prevClose,
        range,
        trueRange,
        atr,
        atrPct,
        rangePct,
        trPct,
        change,
        changePct,
        expansion,
        rangeRatio,
        percentile: null,
        regime: 'none',
      });
    }
  }

  // Assign percentile ranks across the full loaded ATR distribution.
  const sortedAtr = rows.map((r) => r.atr).sort((a, b) => a - b);
  const dayMap = {};
  const yearSet = new Set();
  let weekendCount = 0;

  for (const row of rows) {
    const pct = percentileRank(sortedAtr, row.atr);
    row.percentile = pct;
    row.regime = volatilityRegime(pct);
    dayMap[row.date] = row;
    yearSet.add(Number(row.date.slice(0, 4)));
    if (isWeekendDateString(row.date)) weekendCount += 1;
  }

  // Rolling ~1Y baseline (last 252 trading bars, or all available bars if fewer).
  const baselineSlice = rows.slice(-252);
  const baselineAvg = baselineSlice.length > 0
    ? baselineSlice.reduce((acc, r) => acc + r.atr, 0) / baselineSlice.length
    : null;
  const baselineAvgPct = baselineSlice.length > 0
    ? baselineSlice.reduce((acc, r) => acc + (r.atrPct || 0), 0) / baselineSlice.length
    : null;

  return {
    rows,
    dayMap,
    years: [...yearSet].sort((a, b) => a - b),
    baselineAvg,
    baselineAvgPct,
    hasWeekends: weekendCount >= 4,
    latest: rows.length > 0 ? rows[rows.length - 1] : null,
    sortedAtr,
  };
}

/**
 * Build Monday-first weeks for a month calendar with weekly ATR & range averages.
 * `includeWeekends`: false for Mon–Fri markets (Forex/Metals/Indices), true for 24/7 (Crypto).
 */
export function buildAtrMonthWeeks(year, month, dayMap, { includeWeekends = false, sortedAtr = [] } = {}) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const slotCount = includeWeekends ? 7 : 5;
  const weeks = [];
  let slots = Array(7).fill(null);

  function flush() {
    const visible = slots.slice(0, slotCount);
    if (!visible.some(Boolean)) {
      slots = Array(7).fill(null);
      return;
    }
    const activeRows = visible.map((ds) => (ds ? dayMap[ds] : null)).filter(Boolean);
    const avgAtr = activeRows.length > 0
      ? activeRows.reduce((s, r) => s + r.atr, 0) / activeRows.length
      : null;
    const avgAtrPct = activeRows.length > 0
      ? activeRows.reduce((s, r) => s + (r.atrPct || 0), 0) / activeRows.length
      : null;
    const avgRange = activeRows.length > 0
      ? activeRows.reduce((s, r) => s + r.range, 0) / activeRows.length
      : null;
    const avgRangePct = activeRows.length > 0
      ? activeRows.reduce((s, r) => s + (r.rangePct || 0), 0) / activeRows.length
      : null;
    const maxAtr = activeRows.length > 0
      ? Math.max(...activeRows.map((r) => r.atr))
      : null;
    const pct = avgAtr != null && sortedAtr.length > 0 ? percentileRank(sortedAtr, avgAtr) : null;

    weeks.push({
      index: weeks.length + 1,
      days: visible,
      rangeLabel: weekRangeLabel(visible),
      tradingDays: activeRows.length,
      avgAtr,
      avgAtrPct,
      avgRange,
      avgRangePct,
      maxAtr,
      regime: volatilityRegime(pct),
    });
    slots = Array(7).fill(null);
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dow = new Date(year, month - 1, d).getDay();
    const idx = mondayFirstIndex(dow);
    if (idx === 0) flush();
    slots[idx] = dateString(year, month, d);
  }
  flush();

  return weeks;
}

/** Build mini-calendar cells for a month card in the Year overview. */
export function buildAtrMiniMonth(year, month, dayMap, { includeWeekends = false, today = null } = {}) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstIdx = mondayFirstIndex(new Date(year, month - 1, 1).getDay());
  const leading = includeWeekends ? firstIdx : (firstIdx >= 5 ? 0 : firstIdx);
  const cells = [];
  let sumAtr = 0;
  let sumAtrPct = 0;
  let sumRange = 0;
  let count = 0;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const ds = dateString(year, month, d);
    if (!includeWeekends && isWeekendDateString(ds)) continue;
    const row = dayMap[ds] || null;
    if (row) {
      sumAtr += row.atr;
      sumAtrPct += row.atrPct || 0;
      sumRange += row.range;
      count += 1;
    }
    cells.push({
      ds,
      day: d,
      row,
      regime: row ? row.regime : 'none',
      isToday: ds === today,
    });
  }

  return {
    month,
    leading,
    cells,
    count,
    avgAtr: count > 0 ? sumAtr / count : null,
    avgAtrPct: count > 0 ? sumAtrPct / count : null,
    avgRange: count > 0 ? sumRange / count : null,
  };
}

/** Summarize KPI metrics for any slice of daily ATR rows (a month, a year, or full history). */
export function summarizeAtrPeriod(rows, { baselineAvg = null, baselineAvgPct = null } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      count: 0,
      avgAtr: null,
      avgAtrPct: null,
      avgRange: null,
      avgRangePct: null,
      avgRangeToAtr: null,
      peakAtrDay: null,
      peakRangeDay: null,
      minAtrDay: null,
      vsBaselinePct: null,
      vsBaselinePctUnit: null,
      expansionDays: 0,
    };
  }

  let sumAtr = 0;
  let sumAtrPct = 0;
  let sumRange = 0;
  let sumRangePct = 0;
  let sumRatio = 0;
  let ratioCount = 0;
  let expansionDays = 0;
  let peakAtrDay = rows[0];
  let peakRangeDay = rows[0];
  let minAtrDay = rows[0];

  for (const r of rows) {
    sumAtr += r.atr;
    sumAtrPct += r.atrPct || 0;
    sumRange += r.range;
    sumRangePct += r.rangePct || 0;
    if (Number.isFinite(r.rangeRatio)) {
      sumRatio += r.rangeRatio;
      ratioCount += 1;
    }
    if (Number.isFinite(r.expansion) && r.expansion >= 1.25) expansionDays += 1;
    if (r.atr > peakAtrDay.atr) peakAtrDay = r;
    if (r.range > peakRangeDay.range) peakRangeDay = r;
    if (r.atr < minAtrDay.atr) minAtrDay = r;
  }

  const n = rows.length;
  const avgAtr = sumAtr / n;
  const avgAtrPct = sumAtrPct / n;
  const avgRange = sumRange / n;
  const avgRangePct = sumRangePct / n;
  const vsBaselinePct = baselineAvg && baselineAvg > 0 ? ((avgAtr - baselineAvg) / baselineAvg) * 100 : null;
  const vsBaselinePctUnit = baselineAvgPct && baselineAvgPct > 0 ? ((avgAtrPct - baselineAvgPct) / baselineAvgPct) * 100 : null;

  return {
    count: n,
    avgAtr,
    avgAtrPct,
    avgRange,
    avgRangePct,
    avgRangeToAtr: ratioCount > 0 ? (sumRatio / ratioCount) * 100 : null,
    peakAtrDay,
    peakRangeDay,
    minAtrDay,
    vsBaselinePct,
    vsBaselinePctUnit,
    expansionDays,
  };
}

const WEEKDAY_LABELS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

/** Average daily range and ATR grouped by day of week (Mon–Fri, or Mon–Sun for crypto). */
export function summarizeAtrByWeekday(rows, { includeWeekends = false } = {}) {
  const countSlots = includeWeekends ? 7 : 5;
  const buckets = Array.from({ length: countSlots }, (_, i) => ({
    index: i,
    label: WEEKDAY_LABELS[i],
    count: 0,
    sumAtr: 0,
    sumAtrPct: 0,
    sumRange: 0,
    sumRangePct: 0,
  }));

  for (const r of rows || []) {
    const [y, m, d] = r.date.split('-').map(Number);
    const idx = mondayFirstIndex(new Date(y, m - 1, d).getDay());
    if (idx >= countSlots) continue;
    const b = buckets[idx];
    b.count += 1;
    b.sumAtr += r.atr;
    b.sumAtrPct += r.atrPct || 0;
    b.sumRange += r.range;
    b.sumRangePct += r.rangePct || 0;
  }

  return buckets.map((b) => ({
    index: b.index,
    label: b.label,
    count: b.count,
    avgAtr: b.count > 0 ? b.sumAtr / b.count : null,
    avgAtrPct: b.count > 0 ? b.sumAtrPct / b.count : null,
    avgRange: b.count > 0 ? b.sumRange / b.count : null,
    avgRangePct: b.count > 0 ? b.sumRangePct / b.count : null,
  }));
}

/** Standard stop-loss / profit-target ATR multiples for a day's ATR. */
export function atrMultiples(atr, close = null) {
  if (!Number.isFinite(atr) || atr <= 0) return [];
  return [0.5, 1, 1.5, 2].map((mult) => ({
    mult,
    label: `${mult}× ATR`,
    value: atr * mult,
    pct: Number.isFinite(close) && close > 0 ? ((atr * mult) / close) * 100 : null,
  }));
}
