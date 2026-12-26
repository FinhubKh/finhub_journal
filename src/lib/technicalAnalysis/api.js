import { authFetch } from '../../api/auth';

/**
 * Fetch up to 5 years of daily OHLC candles for any trading pair via /v1/market/candles.
 * Uses authFetch so expiring Supabase sessions refresh automatically before calling the proxy.
 */
export async function fetchDailyPairCandles(symbolId, { range = '5y', signal } = {}) {
  const params = new URLSearchParams({
    symbol: symbolId,
    interval: '1d',
    range,
    custom: '1',
  });
  const res = await authFetch(`/v1/market/candles?${params}`, { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Could not load daily candles for ${symbolId}`);
  }
  return {
    symbol: body.symbol || symbolId,
    yahoo: body.yahoo || null,
    timezone: body.timezone || 'UTC',
    currency: body.currency || null,
    shortName: body.shortName || null,
    bars: Array.isArray(body.bars) ? body.bars : [],
  };
}

/**
 * Fetch up to 3 months of hourly (60m) OHLC candles for session volatility and HOD/LOD analytics.
 */
export async function fetchHourlyPairCandles(symbolId, { range = '3mo', signal } = {}) {
  const params = new URLSearchParams({
    symbol: symbolId,
    interval: '60m',
    range,
    custom: '1',
  });
  const res = await authFetch(`/v1/market/candles?${params}`, { signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Could not load hourly candles for ${symbolId}`);
  }
  return {
    symbol: body.symbol || symbolId,
    yahoo: body.yahoo || null,
    timezone: body.timezone || 'UTC',
    currency: body.currency || null,
    shortName: body.shortName || null,
    bars: Array.isArray(body.bars) ? body.bars : [],
  };
}
