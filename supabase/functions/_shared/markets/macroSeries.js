/**
 * Where each currency × indicator comes from. Shared by the macro-sync Edge Function and the
 * frontend (src/lib/macro.js reads `period`, `label` and `note`).
 *
 *   kind 'bis'      BIS WS_CBPOL policy rates (no key), checked 2026-11-28; daily, stored as the
 *                   last value of each month.
 *   kind 'fred'     FRED series, checked 2026-11-28 (needs FRED_API_KEY).
 *   kind 'calendar' no current series: derived from saved economic_events actuals, labelled by
 *                   release date. One title per pair, so the note always describes what is
 *                   shown (fallback.js still takes several, in order of preference).
 *   transform       see transforms.js. period 'month' | 'quarter' | 'release'.
 *   label / note    optional row label and source note shown on the card.
 */

export const MACRO_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD'];
export const MACRO_INDICATORS = ['policy_rate', 'cpi_yoy', 'gdp_qoq', 'unemployment'];
export const MACRO_TRANSFORMS = ['level', 'yoy', 'qoq', 'monthly_last'];

const bis = (area, extra = {}) => ({ kind: 'bis', bisKey: `D.${area}`, transform: 'monthly_last', period: 'month', ...extra });
const fred = (seriesId, transform, period, extra = {}) => ({ kind: 'fred', seriesId, transform, period, ...extra });
const calendar = (title, extra = {}) => ({ kind: 'calendar', titles: [title], period: 'release', ...extra });

export const MACRO_SERIES = {
  USD: {
    policy_rate: bis('US', { note: 'mid-point of the Fed funds target range' }),
    cpi_yoy: fred('CPIAUCSL', 'yoy', 'month'),
    gdp_qoq: fred('GDPC1', 'qoq', 'quarter'),
    unemployment: fred('UNRATE', 'level', 'month'),
  },
  EUR: {
    policy_rate: bis('XM', { label: 'Deposit rate', note: 'ECB deposit facility rate (the steering rate since Sep 2024)' }),
    cpi_yoy: fred('CP0000EZ19M086NEST', 'yoy', 'month'),
    gdp_qoq: fred('CLVMNACSCAB1GQEA19', 'qoq', 'quarter'),
    unemployment: calendar('Unemployment Rate'),
  },
  GBP: {
    policy_rate: bis('GB'),
    cpi_yoy: calendar('CPI y/y'),
    gdp_qoq: fred('NAEXKP01GBQ657S', 'level', 'quarter'),
    unemployment: fred('LRHUTTTTGBM156S', 'level', 'month'),
  },
  JPY: {
    policy_rate: bis('JP'),
    // The calendar carries no headline national CPI y/y for Japan.
    cpi_yoy: calendar('National Core CPI y/y', { note: 'national core CPI (excludes fresh food), not headline CPI' }),
    gdp_qoq: fred('NAEXKP01JPQ657S', 'level', 'quarter'),
    unemployment: fred('LRHUTTTTJPM156S', 'level', 'month'),
  },
  AUD: {
    policy_rate: bis('AU'),
    cpi_yoy: calendar('CPI y/y'),
    gdp_qoq: fred('NAEXKP01AUQ657S', 'level', 'quarter'),
    unemployment: fred('LRHUTTTTAUM156S', 'level', 'month'),
  },
  CAD: {
    policy_rate: bis('CA'),
    // The calendar carries CPI m/m and the Bank of Canada core measures (Median / Trimmed /
    // Common CPI y/y), not headline CPI y/y.
    cpi_yoy: calendar('Median CPI y/y', { note: 'CPI-median (a Bank of Canada core measure), not headline CPI' }),
    gdp_qoq: fred('NAEXKP01CAQ657S', 'level', 'quarter'),
    unemployment: fred('LRHUTTTTCAM156S', 'level', 'month'),
  },
  CHF: {
    policy_rate: bis('CH'),
    cpi_yoy: fred('CP0000CHM086NEST', 'yoy', 'month', { note: 'HICP (Eurostat), not the national CPI' }),
    gdp_qoq: fred('NAEXKP01CHQ657S', 'level', 'quarter'),
    unemployment: fred('LRHUTTTTCHQ156S', 'level', 'quarter', { note: 'ILO rate, quarterly' }),
  },
  NZD: {
    policy_rate: bis('NZ'),
    cpi_yoy: calendar('CPI y/y'),
    gdp_qoq: fred('NAEXKP01NZQ657S', 'level', 'quarter'),
    unemployment: fred('LRHUTTTTNZQ156S', 'level', 'quarter'),
  },
};

/** The config for one currency × indicator, or null. */
export function macroSeriesFor(currency, indicator) {
  return MACRO_SERIES[currency]?.[indicator] ?? null;
}

/** Every currency × indicator in display order: [{ currency, indicator, ...config }]. */
export function macroSeriesList() {
  return MACRO_CURRENCIES.flatMap((currency) =>
    MACRO_INDICATORS.map((indicator) => ({ currency, indicator, ...MACRO_SERIES[currency][indicator] })),
  );
}
