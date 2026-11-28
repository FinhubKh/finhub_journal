import {
  MACRO_CURRENCIES,
  MACRO_INDICATORS,
  macroSeriesFor,
} from '../../supabase/functions/_shared/markets/macroSeries.js';

/**
 * Macro view logic (v2 Macro page). Pure. Rows are macro_indicators rows
 * ({ currency, indicator, period, value, source }, src/api/markets.js). The series config is
 * shared with the macro-sync Edge Function, so "as of" labels match how a period was stored.
 */

export { MACRO_CURRENCIES, MACRO_INDICATORS };

export const CENTRAL_BANKS = {
  USD: 'Federal Reserve',
  EUR: 'European Central Bank',
  GBP: 'Bank of England',
  JPY: 'Bank of Japan',
  AUD: 'Reserve Bank of Australia',
  CAD: 'Bank of Canada',
  CHF: 'Swiss National Bank',
  NZD: 'Reserve Bank of New Zealand',
};

export const INDICATOR_INFO = {
  policy_rate: { label: 'Policy rate', decimals: 2 },
  cpi_yoy: { label: 'CPI y/y', decimals: 1 },
  gdp_qoq: { label: 'GDP q/q', decimals: 1 },
  unemployment: { label: 'Unemployment', decimals: 1 },
};

export const SPARK_POINTS = 24;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EPSILON = 1e-9;

/** 3.75 → '3.75%' (policy rate) / '3.8%' (others); never "-0.0%". */
export function formatIndicatorValue(indicator, value) {
  const n = value === null || value === undefined || value === '' ? NaN : Number(value);
  if (!Number.isFinite(n)) return '—';
  const text = n.toFixed(INDICATOR_INFO[indicator]?.decimals ?? 1);
  return `${/^-0(\.0+)?$/.test(text) ? text.slice(1) : text}%`;
}

const hasValue = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/**
 * One currency × indicator, oldest first: [{ period, value, source }]. Rows without a value
 * are skipped (Number(null) would read as 0), and each period appears once: the last row
 * given for it wins, so a duplicate never makes "previous" equal "latest".
 */
export function seriesFor(rows, currency, indicator) {
  const byPeriod = new Map();
  for (const r of rows) {
    if (r.currency !== currency || r.indicator !== indicator || !hasValue(r.value)) continue;
    const period = String(r.period).slice(0, 10);
    byPeriod.delete(period);
    byPeriod.set(period, { period, value: Number(r.value), source: r.source });
  }
  return [...byPeriod.values()].sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
}

/** 'up' | 'down' | 'flat', or null when there is no previous value to compare with. */
export function trendOf(latest, previous) {
  if (previous === null || previous === undefined) return null;
  const diff = latest - previous;
  if (diff > EPSILON) return 'up';
  if (diff < -EPSILON) return 'down';
  return 'flat';
}

/** Screen-reader text of a trend; null for no trend. */
export function trendText(trend) {
  if (trend === null || trend === undefined) return null;
  return trend === 'up' ? 'up' : trend === 'down' ? 'down' : 'unchanged';
}

/**
 * The point "previous" compares with. For policy rates that is the last different level
 * (a rate is unchanged for months between decisions); otherwise the period before.
 */
export function previousPoint(series, indicator) {
  if (series.length < 2) return null;
  const latest = series[series.length - 1];
  if (indicator === 'policy_rate') {
    for (let i = series.length - 2; i >= 0; i -= 1) {
      if (Math.abs(series[i].value - latest.value) > EPSILON) return series[i];
    }
  }
  return series[series.length - 2];
}

/** "Oct 2026", "Q3 2026", or "5 Nov 2026" for calendar-derived values (their release date). */
export function periodLabel(point, currency, indicator) {
  const [y, m, d] = point.period.split('-').map(Number);
  if (String(point.source).startsWith('calendar:')) return `${d} ${MONTHS[m - 1]} ${y}`;
  if (macroSeriesFor(currency, indicator)?.period === 'quarter') return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
  return `${MONTHS[m - 1]} ${y}`;
}

/** "as of Oct 2026" / "released 5 Nov 2026". */
export function asOfLabel(point, currency, indicator) {
  const when = periodLabel(point, currency, indicator);
  return String(point.source).startsWith('calendar:') ? `released ${when}` : `as of ${when}`;
}

/** 'fred:UNRATE' → 'FRED series UNRATE'; 'bis:D.US' → 'BIS policy rate D.US'; 'calendar:…' likewise. */
export function sourceLabel(source) {
  const text = String(source ?? '');
  if (text.startsWith('fred:')) return `FRED series ${text.slice(5)}`;
  if (text.startsWith('bis:')) return `BIS policy rate ${text.slice(4)}`;
  if (text.startsWith('calendar:')) return `Forex Factory calendar: ${text.slice(9)}`;
  return text;
}

/** The row label: the indicator's, unless the series config names it ("Deposit rate"). */
export function rowLabel(currency, indicator) {
  return macroSeriesFor(currency, indicator)?.label ?? INDICATOR_INFO[indicator].label;
}

/** What a source measures, when it differs from the label ("HICP (Eurostat), …"), or null. */
export function seriesNote(currency, indicator) {
  return macroSeriesFor(currency, indicator)?.note ?? null;
}

/** Latest, previous, trend and sparkline of one series, or null when there is no data. */
export function summariseIndicator(series, currency, indicator) {
  if (!series.length) return null;
  const latest = series[series.length - 1];
  const previous = previousPoint(series, indicator);
  const trend = trendOf(latest.value, previous?.value);
  return {
    latest: latest.value,
    latestText: formatIndicatorValue(indicator, latest.value),
    previousText: previous ? formatIndicatorValue(indicator, previous.value) : null,
    trend,
    asOf: asOfLabel(latest, currency, indicator),
    spark: series.slice(-SPARK_POINTS).map((p) => p.value),
    fromCalendar: String(latest.source).startsWith('calendar:'),
  };
}

/**
 * The eight cards in fixed order, each with its four indicator rows (summary null = no data)
 * and the source notes for its line under the rows ("CPI y/y: HICP (Eurostat), …").
 */
export function buildMacroCards(rows) {
  return MACRO_CURRENCIES.map((code) => ({
    code,
    bank: CENTRAL_BANKS[code],
    rows: MACRO_INDICATORS.map((id) => ({
      id,
      label: rowLabel(code, id),
      summary: summariseIndicator(seriesFor(rows, code, id), code, id),
    })),
    notes: MACRO_INDICATORS
      .filter((id) => seriesNote(code, id))
      .map((id) => `${rowLabel(code, id)}: ${seriesNote(code, id)}`),
  }));
}

/** SVG polyline points for a sparkline in a width × height box (pad keeps the stroke inside). */
export function sparklinePoints(values, width, height, pad = 2) {
  if (!values.length) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const yOf = (v) => (span < EPSILON ? height / 2 : pad + (1 - (v - min) / span) * (height - pad * 2));
  const fmt = (n) => Number(n.toFixed(2));
  const points = values.map((v, i) => `${fmt(pad + i * step)},${fmt(yOf(v))}`);
  return values.length === 1 ? `${pad},${fmt(yOf(values[0]))} ${width - pad},${fmt(yOf(values[0]))}` : points.join(' ');
}

/** Text alternative of a sparkline. */
export function sparkAlt(values, indicator) {
  if (!values.length) return 'No history';
  const first = formatIndicatorValue(indicator, values[0]);
  const last = formatIndicatorValue(indicator, values[values.length - 1]);
  return `Last ${values.length} readings, from ${first} to ${last}`;
}

/** History dialog table, newest first. */
export function historyRows(series, currency, indicator) {
  return [...series].reverse().map((p) => ({
    period: p.period,
    label: periodLabel(p, currency, indicator),
    value: formatIndicatorValue(indicator, p.value),
  }));
}

/** Line chart data for the history dialog. */
export function historyChart(series, currency, indicator) {
  return {
    labels: series.map((p) => periodLabel(p, currency, indicator)),
    values: series.map((p) => p.value),
  };
}

/** Text alternative of the history chart. */
export function historyAlt(series, currency, indicator) {
  const label = `${currency} ${rowLabel(currency, indicator)}`;
  if (!series.length) return `${label}: no data`;
  const values = series.map((p) => p.value);
  const first = periodLabel(series[0], currency, indicator);
  const last = periodLabel(series[series.length - 1], currency, indicator);
  const fmt = (v) => formatIndicatorValue(indicator, v);
  return `${label} from ${first} to ${last}: latest ${fmt(values[values.length - 1])}, `
    + `lowest ${fmt(Math.min(...values))}, highest ${fmt(Math.max(...values))}.`;
}
