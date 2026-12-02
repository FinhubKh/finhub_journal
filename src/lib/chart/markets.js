/** Symbols and timeframes of the v2 chart. Pure data, shared by the chart page and its tests. */

export const CHART_SYMBOLS = Object.freeze([
  { id: 'XAUUSD', label: 'XAUUSD', name: 'Gold / US Dollar', group: 'Metals', provider: 'sample', decimals: 2, base: 2650, vol: 0.0012 },
  { id: 'EURUSD', label: 'EURUSD', name: 'Euro / US Dollar', group: 'Forex', provider: 'sample', decimals: 5, base: 1.085, vol: 0.0004 },
  { id: 'GBPUSD', label: 'GBPUSD', name: 'British Pound / US Dollar', group: 'Forex', provider: 'sample', decimals: 5, base: 1.27, vol: 0.0005 },
  { id: 'USDJPY', label: 'USDJPY', name: 'US Dollar / Japanese Yen', group: 'Forex', provider: 'sample', decimals: 3, base: 150.2, vol: 0.0004 },
  { id: 'NAS100', label: 'NAS100', name: 'Nasdaq 100', group: 'Indices', provider: 'sample', decimals: 1, base: 21000, vol: 0.0009 },
  { id: 'US30', label: 'US30', name: 'Dow Jones 30', group: 'Indices', provider: 'sample', decimals: 1, base: 43000, vol: 0.0007 },
  { id: 'BTCUSDT', label: 'BTCUSDT', name: 'Bitcoin / Tether', group: 'Crypto', provider: 'binance', decimals: 2, base: 95000, vol: 0.002 },
  { id: 'ETHUSDT', label: 'ETHUSDT', name: 'Ethereum / Tether', group: 'Crypto', provider: 'binance', decimals: 2, base: 3500, vol: 0.0025 },
]);

export const DEFAULT_CHART_SYMBOL = 'XAUUSD';

export const TIMEFRAMES = Object.freeze([
  { id: '1m', label: '1m', ms: 60_000, period: { type: 'minute', span: 1 }, binance: '1m' },
  { id: '5m', label: '5m', ms: 300_000, period: { type: 'minute', span: 5 }, binance: '5m' },
  { id: '15m', label: '15m', ms: 900_000, period: { type: 'minute', span: 15 }, binance: '15m' },
  { id: '30m', label: '30m', ms: 1_800_000, period: { type: 'minute', span: 30 }, binance: '30m' },
  { id: '1h', label: '1h', ms: 3_600_000, period: { type: 'hour', span: 1 }, binance: '1h' },
  { id: '4h', label: '4h', ms: 14_400_000, period: { type: 'hour', span: 4 }, binance: '4h' },
  { id: '1D', label: '1D', ms: 86_400_000, period: { type: 'day', span: 1 }, binance: '1d' },
  { id: '1W', label: '1W', ms: 604_800_000, period: { type: 'week', span: 1 }, binance: '1w' },
]);

export const DEFAULT_TIMEFRAME = '15m';

export function chartSymbol(id) {
  return CHART_SYMBOLS.find((s) => s.id === id) || CHART_SYMBOLS[0];
}

export function isChartSymbol(id) {
  return CHART_SYMBOLS.some((s) => s.id === id);
}

export function timeframe(id) {
  return TIMEFRAMES.find((t) => t.id === id) || TIMEFRAMES.find((t) => t.id === DEFAULT_TIMEFRAME);
}

export function isTimeframe(id) {
  return TIMEFRAMES.some((t) => t.id === id);
}

/** Symbols grouped for the picker, in list order: [['Metals', [...]], ['Forex', [...]], ...]. */
export function symbolGroups() {
  const groups = new Map();
  for (const s of CHART_SYMBOLS) {
    if (!groups.has(s.group)) groups.set(s.group, []);
    groups.get(s.group).push(s);
  }
  return [...groups.entries()];
}

/** Does this symbol show real market data, or the built-in sample series? */
export function isLiveSymbol(id) {
  return chartSymbol(id).provider !== 'sample';
}
