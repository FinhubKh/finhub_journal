/**
 * Trading session volatility & HOD/LOD probability analytics from hourly (60m) OHLC candles.
 * Pure functions — no React or browser globals — unit-tested.
 */

export const TRADING_SESSIONS = Object.freeze([
  { id: 'asia', label: 'Asia', subtitle: 'Tokyo · Sydney', startUtc: 0, endUtc: 8 },
  { id: 'london', label: 'London', subtitle: 'European open', startUtc: 7, endUtc: 16 },
  { id: 'newyork', label: 'New York', subtitle: 'US open & cash', startUtc: 12, endUtc: 21 },
  { id: 'overlap', label: 'LDN–NY Overlap', subtitle: 'Peak liquidity', startUtc: 12, endUtc: 16 },
]);

export const SESSION_LOOKBACKS = Object.freeze([
  { id: '20', label: '1M', days: 20 },
  { id: '45', label: '2M', days: 45 },
  { id: '60', label: '3M', days: 60 },
]);

export function isUtcHourInSession(utcHour, session) {
  if (!session || !Number.isFinite(utcHour)) return false;
  return utcHour >= session.startUtc && utcHour < session.endUtc;
}

export function isSessionActiveNow(session, now = new Date()) {
  const utcHour = now.getUTCHours();
  return isUtcHourInSession(utcHour, session);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatClockMinutes(totalMinutes) {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/**
 * Format a session's start–end window in either UTC or the visitor's local timezone offset.
 * `offsetMinutes` follows standard east-positive convention (e.g. +420 for UTC+7 Phnom Penh).
 */
export function formatSessionWindow(session, { useLocal = true, offsetMinutes = 0 } = {}) {
  const shift = useLocal ? offsetMinutes : 0;
  const start = formatClockMinutes(session.startUtc * 60 + shift);
  const end = formatClockMinutes(session.endUtc * 60 + shift);
  return useLocal ? `${start}–${end}` : `${start}–${end} UTC`;
}

/** Short timezone badge label (e.g. "UTC+7", "UTC-5", "UTC"). */
export function formatOffsetLabel(offsetMinutes = 0) {
  if (!Number.isFinite(offsetMinutes) || offsetMinutes === 0) return 'UTC';
  const sign = offsetMinutes > 0 ? '+' : '−';
  const abs = Math.abs(Math.round(offsetMinutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${pad2(m)}`;
}

function median(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values) {
  if (!values || values.length === 0) return null;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/**
 * Analyze hourly OHLC candles into:
 *   - 4 trading sessions (Asia, London, New York, LDN–NY Overlap): avg/median/peak range, % of daily range, HOD/LOD %
 *   - 24-hour UTC volatility profile (00..23): avg hourly range, % of price, HOD/LOD hit rate, peak hour
 */
export function analyzeSessions(bars, { lookbackDays = 60, now = new Date() } = {}) {
  if (!Array.isArray(bars) || bars.length === 0) return null;

  // Deduplicate and sort valid hourly candles chronologically.
  const byTs = new Map();
  for (const b of bars) {
    if (!b) continue;
    const ts = Number(b.timestamp);
    const open = Number(b.open);
    const high = Number(b.high);
    const low = Number(b.low);
    const close = Number(b.close);
    if (![ts, open, high, low, close].every(Number.isFinite)) continue;
    if (high < low || close <= 0) continue;
    byTs.set(ts, { timestamp: ts, open, high, low, close });
  }
  const clean = [...byTs.values()].sort((a, b) => a.timestamp - b.timestamp);
  if (clean.length === 0) return null;

  // Group hourly bars by UTC trading date (YYYY-MM-DD).
  const byDay = new Map();
  for (const bar of clean) {
    const dt = new Date(bar.timestamp);
    const dayKey = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    const utcHour = dt.getUTCHours();
    if (!byDay.has(dayKey)) byDay.set(dayKey, []);
    byDay.get(dayKey).push({ ...bar, utcHour });
  }

  const allDays = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, list]) => ({ date, bars: list }));

  // Exclude very sparse partial days (< 4 hourly bars) when fuller days exist.
  const fullDays = allDays.filter((d) => d.bars.length >= 4);
  const pool = fullDays.length > 0 ? fullDays : allDays;
  const recentDays = pool.slice(-Math.max(1, lookbackDays));
  if (recentDays.length === 0) return null;

  const sessionStats = new Map(
    TRADING_SESSIONS.map((s) => [s.id, {
      ranges: [],
      rangePcts: [],
      shares: [],
      hodHits: 0,
      lodHits: 0,
      eitherHits: 0,
    }]),
  );

  const hourBuckets = Array.from({ length: 24 }, (_, h) => ({
    utcHour: h,
    ranges: [],
    rangePcts: [],
    hodHits: 0,
    lodHits: 0,
  }));

  const dailyRanges = [];
  const dailyRangePcts = [];

  for (const day of recentDays) {
    let dayHigh = -Infinity;
    let dayLow = Infinity;
    for (const b of day.bars) {
      if (b.high > dayHigh) dayHigh = b.high;
      if (b.low < dayLow) dayLow = b.low;
    }
    const dayClose = day.bars[day.bars.length - 1].close;
    const dayRange = Math.max(0, dayHigh - dayLow);
    const eps = Math.max(1e-9, dayRange * 1e-6);

    dailyRanges.push(dayRange);
    if (dayClose > 0) dailyRangePcts.push((dayRange / dayClose) * 100);

    // Record hourly volatility + HOD/LOD hours.
    const hodHoursSeen = new Set();
    const lodHoursSeen = new Set();
    for (const b of day.bars) {
      const slot = hourBuckets[b.utcHour];
      const r = Math.max(0, b.high - b.low);
      slot.ranges.push(r);
      if (b.close > 0) slot.rangePcts.push((r / b.close) * 100);
      if (b.high >= dayHigh - eps && !hodHoursSeen.has(b.utcHour)) {
        slot.hodHits += 1;
        hodHoursSeen.add(b.utcHour);
      }
      if (b.low <= dayLow + eps && !lodHoursSeen.has(b.utcHour)) {
        slot.lodHits += 1;
        lodHoursSeen.add(b.utcHour);
      }
    }

    // Aggregate each session within the day.
    for (const session of TRADING_SESSIONS) {
      const inSess = day.bars.filter((b) => isUtcHourInSession(b.utcHour, session));
      if (inSess.length === 0) continue;
      let sHigh = -Infinity;
      let sLow = Infinity;
      for (const b of inSess) {
        if (b.high > sHigh) sHigh = b.high;
        if (b.low < sLow) sLow = b.low;
      }
      const sClose = inSess[inSess.length - 1].close;
      const sRange = Math.max(0, sHigh - sLow);
      const st = sessionStats.get(session.id);
      st.ranges.push(sRange);
      if (sClose > 0) st.rangePcts.push((sRange / sClose) * 100);
      if (dayRange > 0) st.shares.push(Math.min(100, (sRange / dayRange) * 100));

      const hitHod = sHigh >= dayHigh - eps;
      const hitLod = sLow <= dayLow + eps;
      if (hitHod) st.hodHits += 1;
      if (hitLod) st.lodHits += 1;
      if (hitHod || hitLod) st.eitherHits += 1;
    }
  }

  const totalDays = recentDays.length;
  const sessions = TRADING_SESSIONS.map((s) => {
    const st = sessionStats.get(s.id);
    const n = st.ranges.length;
    return {
      ...s,
      sampleDays: n,
      avgRange: mean(st.ranges),
      medianRange: median(st.ranges),
      peakRange: n > 0 ? Math.max(...st.ranges) : null,
      avgRangePct: mean(st.rangePcts),
      avgShareOfDayPct: mean(st.shares),
      hodPct: n > 0 ? (st.hodHits / totalDays) * 100 : 0,
      lodPct: n > 0 ? (st.lodHits / totalDays) * 100 : 0,
      eitherExtremePct: n > 0 ? (st.eitherHits / totalDays) * 100 : 0,
      isActiveNow: isSessionActiveNow(s, now),
    };
  });

  const hours = hourBuckets.map((hb) => ({
    utcHour: hb.utcHour,
    count: hb.ranges.length,
    avgRange: mean(hb.ranges),
    avgRangePct: mean(hb.rangePcts),
    hodPct: totalDays > 0 ? (hb.hodHits / totalDays) * 100 : 0,
    lodPct: totalDays > 0 ? (hb.lodHits / totalDays) * 100 : 0,
    isPeak: false,
  }));

  let peakHourUtc = null;
  let bestHourRange = -1;
  for (const h of hours) {
    if (h.avgRange != null && h.avgRange > bestHourRange) {
      bestHourRange = h.avgRange;
      peakHourUtc = h.utcHour;
    }
  }
  if (peakHourUtc != null) hours[peakHourUtc].isPeak = true;

  // Most active main session (Asia / London / New York, excluding overlap subset so headline is clear).
  const mainSessions = sessions.filter((s) => s.id !== 'overlap' && s.avgRange != null);
  const mostActiveSession = mainSessions.length > 0
    ? mainSessions.reduce((best, s) => (s.avgRange > best.avgRange ? s : best), mainSessions[0])
    : null;

  const activeHourlyRanges = hours.filter((h) => h.avgRange != null).map((h) => h.avgRange);
  const activeHourlyRangePcts = hours.filter((h) => h.avgRangePct != null).map((h) => h.avgRangePct);

  return {
    analyzedDays: totalDays,
    firstDate: recentDays[0].date,
    lastDate: recentDays[recentDays.length - 1].date,
    avgDailyRange: mean(dailyRanges),
    avgDailyRangePct: mean(dailyRangePcts),
    avgHourlyRange: mean(activeHourlyRanges),
    avgHourlyRangePct: mean(activeHourlyRangePcts),
    mostActiveSession,
    peakHourUtc,
    sessions,
    hours,
  };
}

/**
 * Compute 1 or 2 horizontal bar segments (in 0..24 display hours) for a session,
 * handling midnight wrap-around when shifted into a local timezone (e.g. NY 19:00–04:00 in UTC+7).
 */
export function sessionHourSpans(session, { useLocal = true, offsetMinutes = 0 } = {}) {
  if (!session) return [];
  const duration = Math.max(0, Math.min(24, session.endUtc - session.startUtc));
  if (duration === 0) return [];
  const shiftHours = useLocal ? Math.round(offsetMinutes / 60) : 0;
  const start = (((session.startUtc + shiftHours) % 24) + 24) % 24;
  if (start + duration <= 24) {
    return [{ start, span: duration }];
  }
  const firstSpan = 24 - start;
  const secondSpan = duration - firstSpan;
  return [
    { start, span: firstSpan },
    { start: 0, span: secondSpan },
  ];
}

/**
 * Reorder the 24 UTC hour slots onto 00..23 in either Local time or UTC.
 */
export function displayHourlyProfile(hours, { useLocal = true, offsetMinutes = 0 } = {}) {
  if (!Array.isArray(hours) || hours.length === 0) return [];
  const shiftHours = useLocal ? Math.round(offsetMinutes / 60) : 0;
  return hours
    .map((h) => {
      const displayHour = (((h.utcHour + shiftHours) % 24) + 24) % 24;
      return {
        ...h,
        displayHour,
        label: `${pad2(displayHour)}:00`,
        shortLabel: pad2(displayHour),
      };
    })
    .sort((a, b) => a.displayHour - b.displayHour);
}
