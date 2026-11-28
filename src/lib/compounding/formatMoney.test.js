import { describe, expect, it } from 'vitest';
import { accountToConfig } from './account.js';
import { formatMoney, formatMoneyTick } from './formatMoney.js';

describe('formatMoney', () => {
  it('shows dollars with cents and a leading minus', () => {
    expect(formatMoney(1234.5)).toBe('$1,234.50');
    expect(formatMoney(-5.5)).toBe('-$5.50');
    expect(formatMoney(0)).toBe('$0.00');
  });

  it('has a compact form', () => {
    expect(formatMoney(1530, { compact: true })).toBe('$1.5k');
    expect(formatMoney(-12.6, { compact: true })).toBe('-$13');
  });
});

describe('accountToConfig', () => {
  it('fills engine defaults and reads a horizon from the name', () => {
    expect(accountToConfig({ name: '20 weeks run', startingBalance: '100', targetBalance: 500, targetProfitPercent: 10 })).toEqual({
      startingBalance: 100,
      targetBalance: 500,
      targetProfitPercent: 10,
      riskPercent: 2,
      riskRewardRatio: 3,
      timeHorizon: 20,
      stopLossPips: 20,
      stopLossPoints: undefined,
      lotSizeMethod: 'fixed_risk_pips',
      pipValuePerLot: 10,
      pointValuePerLot: 1,
    });
    expect(accountToConfig({ name: 'Run', timeHorizon: 12 }).timeHorizon).toBe(12);
    expect(accountToConfig({ name: 'Run' }).timeHorizon).toBeUndefined();
  });
});

describe('formatMoneyTick', () => {
  it('keeps up to two decimals and passes non-numbers through', () => {
    expect(formatMoneyTick(0.1)).toBe('$0.1');
    expect(formatMoneyTick(-0.25)).toBe('-$0.25');
    expect(formatMoneyTick(12345)).toBe('$12,345');
    expect(formatMoneyTick('x')).toBe('x');
  });
});

describe('formatMoney with a non-finite value', () => {
  it('shows a dash', () => {
    expect(formatMoney(Infinity)).toBe('—');
    expect(formatMoney(NaN, { compact: true })).toBe('—');
  });
});
