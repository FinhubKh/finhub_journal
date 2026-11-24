import { escapeCsvField } from './format.js';

export const TRADE_CSV_HEADERS = Object.freeze(['Date', 'Result', 'R Value', 'PnL (USD)', 'Account', 'Session', 'Notes']);

/** All trades as CSV text (same columns and blanks as classic Settings → Export). */
export function tradesToCsv(trades) {
  const rows = (trades || []).map((t) => [
    t.date,
    t.result,
    t.r_value || '',
    t.pnl_usd || '',
    t.account || '',
    t.session || '',
    t.notes || '',
  ]);
  return [TRADE_CSV_HEADERS, ...rows].map((r) => r.map(escapeCsvField).join(',')).join('\n');
}

/** nxuu-trades-YYYY-MM-DD.csv (ISO date, as classic). */
export function tradesCsvFilename(now = new Date()) {
  return `nxuu-trades-${now.toISOString().split('T')[0]}.csv`;
}
