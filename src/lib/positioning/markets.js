/** Markets on the Positioning tabs. Ids must match POSITIONING_MARKETS in backend/api/positioning-handler.mjs. */

export const POSITIONING_GROUPS = Object.freeze(['Metals & energy', 'Forex', 'Indices', 'Crypto']);

export const MARKETS = Object.freeze([
  { id: 'XAUUSD', label: 'Gold', group: 'Metals & energy' },
  { id: 'XAGUSD', label: 'Silver', group: 'Metals & energy' },
  { id: 'USOIL', label: 'WTI crude oil', group: 'Metals & energy' },
  { id: 'EURUSD', label: 'EUR/USD', group: 'Forex' },
  { id: 'GBPUSD', label: 'GBP/USD', group: 'Forex' },
  { id: 'USDJPY', label: 'USD/JPY', group: 'Forex', invert: 'yen' },
  { id: 'AUDUSD', label: 'AUD/USD', group: 'Forex' },
  { id: 'NZDUSD', label: 'NZD/USD', group: 'Forex' },
  { id: 'USDCAD', label: 'USD/CAD', group: 'Forex', invert: 'Canadian dollar' },
  { id: 'USDCHF', label: 'USD/CHF', group: 'Forex', invert: 'Swiss franc' },
  { id: 'DXY', label: 'US Dollar Index', group: 'Forex' },
  { id: 'NAS100', label: 'Nasdaq 100', group: 'Indices' },
  { id: 'SPX500', label: 'S&P 500', group: 'Indices' },
  { id: 'US30', label: 'Dow Jones 30', group: 'Indices' },
  { id: 'BTCUSD', label: 'Bitcoin', group: 'Crypto', crypto: true },
]);

export const DEFAULT_MARKET = 'XAUUSD';

export function marketById(id) {
  return MARKETS.find((m) => m.id === id) || null;
}

/** Trader groups in each CFTC report, with a plain-language role. `lead` marks the group that drives the headline. */
export const REPORT_GROUPS = Object.freeze({
  disaggregated: [
    { key: 'managedMoney', driver: true, label: 'Hedge funds (managed money)', role: 'Trend followers; they usually move the price.', lead: true },
    { key: 'producers', driver: true, label: 'Producers & merchants', role: 'Hedge real-world production; they tend to sell strength.' },
    { key: 'swapDealers', driver: true, label: 'Swap dealers (banks)', role: 'Bank hedges against client trades.' },
    { key: 'otherReportable', label: 'Other large traders', role: 'Large traders outside the main groups.' },
    { key: 'smallTraders', label: 'Small traders (retail)', role: 'Individual traders below the reporting size.' },
  ],
  tff: [
    { key: 'leveragedFunds', driver: true, label: 'Hedge funds (leveraged)', role: 'Fast money; they usually move the price.', lead: true },
    { key: 'assetManagers', driver: true, label: 'Asset managers', role: 'Pension and mutual funds; slower, long-term.' },
    { key: 'dealers', driver: true, label: 'Dealers (banks)', role: 'Sell-side banks; often take the other side of clients.' },
    { key: 'otherReportable', label: 'Other large traders', role: 'Large traders outside the main groups.' },
    { key: 'smallTraders', label: 'Small traders (retail)', role: 'Individual traders below the reporting size.' },
  ],
});

export const MONTH_NAMES = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
