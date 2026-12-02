import { describe, expect, it, vi } from 'vitest';
import {
  rangeForInterval,
  resolveYahooTicker,
  fetchYahooCandles,
  handleMarketCandles,
} from '../market-candles-handler.mjs';

describe('market candles', () => {
  it('maps FinHub symbols to Yahoo tickers', () => {
    expect(resolveYahooTicker('XAUUSD')).toBe('GC=F');
    expect(resolveYahooTicker('EURUSD')).toBe('EURUSD=X');
    expect(resolveYahooTicker('NOPE')).toBeNull();
  });

  it('picks a Yahoo range for each interval', () => {
    expect(rangeForInterval('5m')).toBe('5d');
    expect(rangeForInterval('15m')).toBe('1mo');
    expect(rangeForInterval('1d')).toBe('2y');
  });

  it('parses Yahoo chart JSON into KLine bars', async () => {
    const fake = {
      ok: true,
      async json() {
        return {
          chart: {
            result: [{
              timestamp: [1700000000, 1700000900],
              indicators: {
                quote: [{
                  open: [1.1, 1.2],
                  high: [1.15, 1.25],
                  low: [1.05, 1.15],
                  close: [1.12, 1.22],
                  volume: [10, 20],
                }],
              },
            }],
          },
        };
      },
    };
    const result = await fetchYahooCandles({
      symbolId: 'EURUSD',
      interval: '15m',
      fetchImpl: async () => fake,
    });
    expect(result.status).toBe(200);
    expect(result.body.bars).toEqual([
      { timestamp: 1700000000000, open: 1.1, high: 1.15, low: 1.05, close: 1.12, volume: 10 },
      { timestamp: 1700000900000, open: 1.2, high: 1.25, low: 1.15, close: 1.22, volume: 20 },
    ]);
  });

  it('rejects unauthenticated candle requests', async () => {
    const result = await handleMarketCandles(
      { url: '/v1/market/candles?symbol=EURUSD&interval=15m', headers: {} },
      { supabaseUrl: 'https://example.supabase.co', anonKey: 'anon' },
    );
    expect(result.status).toBe(401);
  });

  it('serves candles for an authenticated user', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (String(url).includes('/auth/v1/user')) {
        return { ok: true, async json() { return { id: 'user-1' }; } };
      }
      return {
        ok: true,
        async json() {
          return {
            chart: {
              result: [{
                timestamp: [1700000000],
                indicators: {
                  quote: [{ open: [1], high: [1], low: [1], close: [1], volume: [0] }],
                },
              }],
            },
          };
        },
      };
    });
    vi.stubGlobal('fetch', fetchImpl);
    try {
      const result = await handleMarketCandles(
        {
          url: '/v1/market/candles?symbol=EURUSD&interval=15m',
          headers: { authorization: 'Bearer user-token' },
        },
        {
          supabaseUrl: 'https://example.supabase.co',
          anonKey: 'anon',
          fetch: fetchImpl,
        },
      );
      expect(result.status).toBe(200);
      expect(result.body.bars).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
