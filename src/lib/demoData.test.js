import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNT_NAME, DEMO_TRADE_COUNT, buildDemoTrades, demoAccountBody } from './demoData.js';

const NOW = new Date('2026-12-02T10:00:00Z');
const ACCOUNT = { id: 'acc-1', name: DEMO_ACCOUNT_NAME };

describe('demoAccountBody', () => {
  it('is a private demo account, the default only when it is the first', () => {
    expect(demoAccountBody(0)).toMatchObject({ account_type: 'demo', is_public: false, is_default: true });
    expect(demoAccountBody(2).is_default).toBe(false);
  });
});

describe('buildDemoTrades', () => {
  const trades = buildDemoTrades(ACCOUNT, NOW);

  it('makes the requested number of trades for the account', () => {
    expect(trades).toHaveLength(DEMO_TRADE_COUNT);
    expect(trades.every((t) => t.account_id === 'acc-1' && t.account === DEMO_ACCOUNT_NAME)).toBe(true);
  });

  it('is deterministic for the same date', () => {
    expect(buildDemoTrades(ACCOUNT, NOW)).toEqual(trades);
  });

  it('only uses weekdays in the past, oldest first', () => {
    const dates = trades.map((t) => t.date);
    expect([...dates].sort()).toEqual(dates);
    for (const d of dates) {
      expect(new Date(`${d}T00:00:00Z`).getUTCDay()).not.toBe(0);
      expect(new Date(`${d}T00:00:00Z`).getUTCDay()).not.toBe(6);
      expect(d < '2026-12-02').toBe(true);
    }
  });

  it('has signed R that matches the result and a believable win rate', () => {
    for (const t of trades) {
      expect(t.result === 'win' ? t.r_value > 0 : t.r_value < 0).toBe(true);
      expect(['asian', 'london', 'ny']).toContain(t.session);
      expect(new Date(t.close_time) > new Date(t.open_time)).toBe(true);
    }
    const wr = trades.filter((t) => t.result === 'win').length / trades.length;
    expect(wr).toBeGreaterThan(0.4);
    expect(wr).toBeLessThan(0.7);
  });
});
