import { describe, expect, it } from 'vitest';
import { breakdownFromTrades, tradeExtremesFromTrades } from './shareOverview.js';

describe('tradeExtremesFromTrades', () => {
  it('returns zeros for empty input', () => {
    expect(tradeExtremesFromTrades([])).toEqual({ bestTrade: 0, worstTrade: 0 });
    expect(tradeExtremesFromTrades(null)).toEqual({ bestTrade: 0, worstTrade: 0 });
  });

  it('finds best and worst', () => {
    expect(tradeExtremesFromTrades([
      { pnl_usd: 10 },
      { pnl_usd: -40 },
      { pnl_usd: 25 },
    ])).toEqual({ bestTrade: 25, worstTrade: -40 });
  });
});

describe('breakdownFromTrades', () => {
  it('groups by symbol, session, direction, outcome', () => {
    const b = breakdownFromTrades([
      { symbol: 'XAUUSD', session: 'london', direction: 'long', result: 'win', pnl_usd: 100 },
      { symbol: 'XAUUSD', session: 'asia', direction: 'short', result: 'loss', pnl_usd: -40 },
      { symbol: 'EURUSD', session: 'london', direction: 'long', result: 'win', pnl_usd: 20 },
    ]);
    expect(b.symbol.find((r) => r.name === 'XAUUSD')).toMatchObject({ count: 2, pnl: 60, wr: 50 });
    expect(b.session.find((r) => r.name === 'london')).toMatchObject({ count: 2, pnl: 120, wr: 100 });
    expect(b.direction.find((r) => r.name === 'long')).toMatchObject({ count: 2, pnl: 120 });
    expect(b.outcome.find((r) => r.name === 'win')).toMatchObject({ count: 2, pnl: 120 });
    expect(b.outcome.find((r) => r.name === 'loss')).toMatchObject({ count: 1, pnl: -40 });
  });
});
