/** Client helpers for /v1/market/candles + KLineChart periods. */

import { getToken } from '../api/auth';

export const CHART_INTERVALS = Object.freeze([
  { id: '5m', label: '5m', period: { type: 'minute', span: 5 }, yahoo: '5m' },
  { id: '15m', label: '15m', period: { type: 'minute', span: 15 }, yahoo: '15m' },
  { id: '30m', label: '30m', period: { type: 'minute', span: 30 }, yahoo: '30m' },
  { id: '1h', label: '1H', period: { type: 'hour', span: 1 }, yahoo: '60m' },
  { id: '1d', label: '1D', period: { type: 'day', span: 1 }, yahoo: '1d' },
]);

export const DEFAULT_INTERVAL = '15m';

export function chartInterval(id) {
  return CHART_INTERVALS.find((i) => i.id === id) || CHART_INTERVALS[1];
}

export async function fetchMarketCandles(symbolId, intervalId = DEFAULT_INTERVAL) {
  const interval = chartInterval(intervalId);
  const params = new URLSearchParams({
    symbol: symbolId,
    interval: interval.yahoo,
  });
  const token = getToken();
  const res = await fetch(`/v1/market/candles?${params}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Could not load candles');
  return Array.isArray(body.bars) ? body.bars : [];
}
