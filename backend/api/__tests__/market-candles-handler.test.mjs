import { describe, expect, it, vi } from 'vitest';
import vercelHandler from '../../../api/v1/market-candles.js';
import {
  rangeForInterval,
  resolveYahooTicker,
  fetchYahooCandles,
  handleMarketCandles,
} from '../market-candles-handler.mjs';

describe('market candles', () => {
  it('maps FinHub symbols, forex crosses, crypto pairs, and indices to Yahoo tickers', () => {
    expect(resolveYahooTicker('XAUUSD')).toBe('GC=F');
    expect(resolveYahooTicker('EURUSD')).toBe('EURUSD=X');
    expect(resolveYahooTicker('EUR/JPY')).toBe('EURJPY=X');
    expect(resolveYahooTicker('gbpnzd')).toBe('GBPNZD=X');
    expect(resolveYahooTicker('USDTHB')).toBe('USDTHB=X');
    expect(resolveYahooTicker('BTCUSDT')).toBe('BTC-USD');
    expect(resolveYahooTicker('SOLUSD')).toBe('SOL-USD');
    expect(resolveYahooTicker('DE40')).toBe('^GDAXI');
    expect(resolveYahooTicker('USOIL')).toBe('CL=F');
    expect(resolveYahooTicker('^GSPC')).toBe('^GSPC');
    expect(resolveYahooTicker('NOPE')).toBeNull();
    expect(resolveYahooTicker('AAPL', { allowDirectTicker: true })).toBe('AAPL');
    expect(resolveYahooTicker('../etc', { allowDirectTicker: true })).toBeNull();
  });

  it('picks a Yahoo range for each interval', () => {
    expect(rangeForInterval('5m')).toBe('5d');
    expect(rangeForInterval('15m')).toBe('1mo');
    expect(rangeForInterval('1d')).toBe('2y');
  });

  it('parses Yahoo chart JSON into KLine bars and returns timezone metadata', async () => {
    const seenUrls = [];
    const fake = {
      ok: true,
      status: 200,
      async json() {
        return {
          chart: {
            result: [{
              meta: { exchangeTimezoneName: 'Europe/London', currency: 'USD', shortName: 'EUR/USD' },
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
      interval: '1d',
      range: '5y',
      fetchImpl: async (url) => {
        seenUrls.push(url);
        return fake;
      },
    });
    expect(result.status).toBe(200);
    expect(seenUrls[0]).toContain('interval=1d&range=5y');
    expect(result.body.timezone).toBe('Europe/London');
    expect(result.body.shortName).toBe('EUR/USD');
    expect(result.body.bars).toEqual([
      { timestamp: 1700000000000, open: 1.1, high: 1.15, low: 1.05, close: 1.12, volume: 10 },
      { timestamp: 1700000900000, open: 1.2, high: 1.25, low: 1.15, close: 1.22, volume: 20 },
    ]);
  });

  it('rejects unsupported range values', async () => {
    const result = await fetchYahooCandles({
      symbolId: 'EURUSD',
      interval: '1d',
      range: '99y',
    });
    expect(result.status).toBe(400);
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

  it('exports a valid Vercel serverless handler with working relative imports', () => {
    expect(typeof vercelHandler).toBe('function');
  });
});
