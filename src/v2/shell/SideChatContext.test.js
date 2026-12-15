import { describe, expect, it } from 'vitest';
import { buildTradeQuestion } from './SideChatContext';

describe('buildTradeQuestion', () => {
  it('formats a trade-specific review prompt with date, symbol, direction, PnL, and R', () => {
    const q = buildTradeQuestion({
      date: '2026-12-14',
      symbol: 'XAUUSD',
      direction: 'BUY',
      pnl_usd: -10.44,
      r_value: -1.2,
    });
    expect(q).toBe(
      'Review my 2026-12-14 XAUUSD buy trade (-$10.44, -1.20R): what execution or risk lesson should I take from it?',
    );
  });

  it('omits zero R cleanly and returns empty string for null trade', () => {
    expect(buildTradeQuestion({ date: '2026-12-15', symbol: 'BTCUSDT', direction: 'sell', pnl_usd: 150, r_value: 0 })).toBe(
      'Review my 2026-12-15 BTCUSDT sell trade (+$150.00): what execution or risk lesson should I take from it?',
    );
    expect(buildTradeQuestion(null)).toBe('');
  });
});
