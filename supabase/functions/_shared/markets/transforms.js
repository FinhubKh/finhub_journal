/**
 * Observation transforms shared by the FRED and BIS loaders. Pure.
 * Points are [{ date: 'YYYY-MM-DD', value }] in ascending date order.
 */

/** History kept for the charts: ten years, plus one more so the first y/y value exists. */
export const HISTORY_YEARS = 11;

/** 'YYYY-01-01' HISTORY_YEARS years before `now`'s year. */
export function observationStart(now) {
  return `${now.getUTCFullYear() - HISTORY_YEARS}-01-01`;
}

const round = (n) => Math.round(n * 10000) / 10000;

/** 'YYYY-MM-DD' moved by whole months (day kept; FRED periods start on day 01). */
export function shiftMonths(ymd, months) {
  const [y, m, d] = ymd.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function percentChange(points, monthsBack) {
  const byDate = new Map(points.map((p) => [p.date, p.value]));
  return points.flatMap((p) => {
    const base = byDate.get(shiftMonths(p.date, -monthsBack));
    return base ? [{ period: p.date, value: round((p.value / base - 1) * 100) }] : [];
  });
}

/**
 * [{ date, value }] → [{ period, value }]:
 *   'level'        value as published (already a percent)
 *   'yoy'          index → % change on the same month a year earlier
 *   'qoq'          level → % change on the previous quarter (not annualised)
 *   'monthly_last' daily rate → the last value of each month, at the month start
 */
export function transformObservations(points, transform) {
  switch (transform) {
    case 'level':
      return points.map((p) => ({ period: p.date, value: round(p.value) }));
    case 'yoy':
      return percentChange(points, 12);
    case 'qoq':
      return percentChange(points, 3);
    case 'monthly_last': {
      const byMonth = new Map();
      for (const p of points) byMonth.set(`${p.date.slice(0, 7)}-01`, round(p.value));
      return [...byMonth].map(([period, value]) => ({ period, value }));
    }
    default:
      throw new Error(`unknown transform "${transform}"`);
  }
}

/** Transformed points → macro_indicators rows. Throws when nothing usable came back. */
export function indicatorRows({ currency, indicator, transform }, points, source) {
  const rows = transformObservations(points, transform).map((r) => ({
    currency,
    indicator,
    period: r.period,
    value: r.value,
    source,
  }));
  if (rows.length === 0) throw new Error('no observations');
  return rows;
}
