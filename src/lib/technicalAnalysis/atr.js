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
/**
 * Normalize, validate, sort chronologically, and deduplicate daily OHLC bars
 * onto their exchange calendar dates (keeping the latest bar per date).
 */
function normalizeDailyBars(bars, timeZone = 'UTC') {
  if (!Array.isArray(bars) || bars.length === 0) return [];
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

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function computeDailyAtrSeries(bars, { period = 14, timeZone = 'UTC' } = {}) {
  const p = Math.max(1, Math.min(100, Math.round(Number(period) || 14)));
  const daily = normalizeDailyBars(bars, timeZone);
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

/**
 * Compute daily ATR exhaustion levels and remaining intraday room from the latest daily bar.
 * Upside exhaustion = Day Low + 1× ATR; Downside exhaustion = Day High − 1× ATR.
 */
export function computeAtrExhaustion(latest) {
  if (!latest || !Number.isFinite(latest.atr) || latest.atr <= 0) return null;
  const { open, high, low, close, atr } = latest;
  if (![open, high, low, close].every((v) => Number.isFinite(v))) return null;

  const usedRange = Math.max(0, high - low);
  const usedPct = (usedRange / atr) * 100;
  const remainingRoom = Math.max(0, atr - usedRange);
  const excessMove = Math.max(0, usedRange - atr);
  const upsideTarget = low + atr;
  const downsideTarget = high - atr;
  const upsideRoom = Math.max(0, upsideTarget - close);
  const downsideRoom = Math.max(0, close - downsideTarget);
  const span = Math.max(upsideTarget - downsideTarget, 1e-9);
  const clampPct = (v) => Math.max(0, Math.min(100, ((v - downsideTarget) / span) * 100));

  return {
    date: latest.date,
    open,
    high,
    low,
    close,
    atr,
    usedRange,
    usedPct,
    remainingRoom,
    remainingPct: close > 0 ? (remainingRoom / close) * 100 : null,
    excessMove,
    excessPct: close > 0 ? (excessMove / close) * 100 : null,
    isExhausted: usedRange >= atr,
    upsideTarget,
    downsideTarget,
    upsideRoom,
    upsideRoomPct: close > 0 ? (upsideRoom / close) * 100 : null,
    downsideRoom,
    downsideRoomPct: close > 0 ? (downsideRoom / close) * 100 : null,
    lowMarkerPct: clampPct(low),
    highMarkerPct: clampPct(high),
    closeMarkerPct: clampPct(close),
  };
}

const METAL_CONTRACTS = Object.freeze({
  XAUUSD: { valuePerPointPerLot: 100, unit: 'lots', spec: '100 oz/lot', decimals: 2 },
  XAGUSD: { valuePerPointPerLot: 5000, unit: 'lots', spec: '5,000 oz/lot', decimals: 2 },
  XPTUSD: { valuePerPointPerLot: 100, unit: 'lots', spec: '100 oz/lot', decimals: 2 },
  XPDUSD: { valuePerPointPerLot: 100, unit: 'lots', spec: '100 oz/lot', decimals: 2 },
  USOIL: { valuePerPointPerLot: 1000, unit: 'lots', spec: '1,000 bbl/lot', decimals: 2 },
  UKOIL: { valuePerPointPerLot: 1000, unit: 'lots', spec: '1,000 bbl/lot', decimals: 2 },
});

const USD_INDEX_IDS = new Set(['NAS100', 'SPX500', 'US30', 'US2000']);

/**
 * Determine exact USD value per 1.0 price move for 1 standard contract/lot.
 * Returns null for non-USD FX crosses where an external conversion rate would be required.
 */
export function contractSpecForPair(meta, price = null) {
  const id = String(meta?.id || '').toUpperCase();
  if (!id) return null;

  if (METAL_CONTRACTS[id]) return METAL_CONTRACTS[id];

  if (USD_INDEX_IDS.has(id)) {
    return { valuePerPointPerLot: 1, unit: 'cts', spec: '$1/pt', decimals: 2 };
  }

  if (meta?.group === 'Crypto' || (id.endsWith('USD') && meta?.tradesWeekends)) {
    const decimals = Number.isFinite(price) && price >= 1000 ? 3 : 2;
    return { valuePerPointPerLot: 1, unit: 'units', spec: '1 coin/unit', decimals };
  }

  // 6-letter Forex pairs with USD quote or USD base have exact USD pip values.
  if (id.length === 6) {
    const base = id.slice(0, 3);
    const quote = id.slice(3, 6);
    if (quote === 'USD') {
      return { valuePerPointPerLot: 100_000, unit: 'lots', spec: '100k/lot', decimals: 2 };
    }
    if (base === 'USD' && Number.isFinite(price) && price > 0) {
      return { valuePerPointPerLot: 100_000 / price, unit: 'lots', spec: '100k/lot', decimals: 2 };
    }
  }

  return null;
}

/**
 * Calculate conservative position size (floored to step) for a USD risk budget and price stop distance.
 */
export function computeAtrLotSize({ riskUsd, stopDistance, meta, price = null }) {
  if (!Number.isFinite(riskUsd) || riskUsd <= 0 || !Number.isFinite(stopDistance) || stopDistance <= 0) {
    return null;
  }
  const spec = contractSpecForPair(meta, price);
  if (!spec || !Number.isFinite(spec.valuePerPointPerLot) || spec.valuePerPointPerLot <= 0) {
    return null;
  }
  const raw = riskUsd / (stopDistance * spec.valuePerPointPerLot);
  const factor = 10 ** spec.decimals;
  const size = Math.floor(raw * factor) / factor;
  return {
    size,
    raw,
    unit: spec.unit,
    spec: spec.spec,
    decimals: spec.decimals,
  };
}

/** Monday-start YYYY-MM-DD key for a calendar date string (pure UTC arithmetic, DST-safe). */
function isoWeekStartKey(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const offset = mondayFirstIndex(dt.getUTCDay());
  dt.setUTCDate(dt.getUTCDate() - offset);
  return dateString(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Aggregate daily bars into higher-timeframe OHLC buckets (week, month, or year). */
function aggregateBarsByKey(daily, keyFn) {
  const map = new Map();
  for (const bar of daily) {
    const key = keyFn(bar.date);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        days: 1,
      });
    } else {
      if (bar.high > existing.high) existing.high = bar.high;
      if (bar.low < existing.low) existing.low = bar.low;
      existing.close = bar.close;
      existing.days += 1;
    }
  }
  return [...map.values()].map((b) => {
    const range = Math.max(0, b.high - b.low);
    return {
      ...b,
      range,
      rangePct: b.close > 0 ? (range / b.close) * 100 : null,
    };
  });
}

function buildTimeframeMove({ id, label, currentLabel, buckets, minFullDays, maxSamples, sampleUnit }) {
  if (!Array.isArray(buckets) || buckets.length === 0) return null;
  const current = buckets[buckets.length - 1];

  // Exclude partial boundary periods (e.g. a 2-day start or in-progress current period)
  // whenever full periods exist so truncated windows never skew the average downward.
  const prior = buckets.length > 1 ? buckets.slice(0, -1) : buckets;
  const full = prior.filter((b) => b.days >= minFullDays);
  const pool = full.length > 0 ? full : (buckets.filter((b) => b.days >= minFullDays).length > 0
    ? buckets.filter((b) => b.days >= minFullDays)
    : buckets);
  const sample = maxSamples ? pool.slice(-maxSamples) : pool;

  const avgRange = sample.reduce((s, b) => s + b.range, 0) / sample.length;
  const pctList = sample.map((b) => b.rangePct).filter((v) => Number.isFinite(v));
  const avgRangePct = pctList.length > 0
    ? pctList.reduce((s, v) => s + v, 0) / pctList.length
    : null;
  const progressPct = avgRange > 0 ? (current.range / avgRange) * 100 : null;

  return {
    id,
    label,
    currentLabel,
    avgRange,
    avgRangePct,
    currentRange: current.range,
    currentRangePct: current.rangePct,
    progressPct,
    sampleCount: sample.length,
    sampleUnit,
  };
}

/**
 * Compute average High–Low move across Daily, Weekly, Monthly, and Yearly timeframes
 * from the loaded daily candle history, alongside the current period's live progress
 * (Latest day, WTD, MTD, YTD).
 */
export function summarizeAverageMoves(bars, { timeZone = 'UTC' } = {}) {
  const daily = normalizeDailyBars(bars, timeZone);
  if (daily.length === 0) return null;

  const dailyBuckets = daily.map((b) => {
    const range = Math.max(0, b.high - b.low);
    return {
      key: b.date,
      days: 1,
      range,
      rangePct: b.close > 0 ? (range / b.close) * 100 : null,
    };
  });
  const weeklyBuckets = aggregateBarsByKey(daily, isoWeekStartKey);
  const monthlyBuckets = aggregateBarsByKey(daily, (ds) => ds.slice(0, 7));
  const yearlyBuckets = aggregateBarsByKey(daily, (ds) => ds.slice(0, 4));

  return {
    daily: buildTimeframeMove({
      id: 'daily',
      label: 'Daily',
      currentLabel: 'Latest',
      buckets: dailyBuckets,
      minFullDays: 1,
      maxSamples: 252,
      sampleUnit: 'd',
    }),
    weekly: buildTimeframeMove({
      id: 'weekly',
      label: 'Weekly',
      currentLabel: 'WTD',
      buckets: weeklyBuckets,
      minFullDays: 4,
      maxSamples: 52,
      sampleUnit: 'w',
    }),
    monthly: buildTimeframeMove({
      id: 'monthly',
      label: 'Monthly',
      currentLabel: 'MTD',
      buckets: monthlyBuckets,
      minFullDays: 12,
      maxSamples: 12,
      sampleUnit: 'm',
    }),
    yearly: buildTimeframeMove({
      id: 'yearly',
      label: 'Yearly',
      currentLabel: 'YTD',
      buckets: yearlyBuckets,
      minFullDays: 180,
      maxSamples: 5,
      sampleUnit: 'y',
    }),
  };
}
