import { describe, expect, it } from 'vitest';
import {
  RESET_LIMITS,
  appLimitsDraft,
  appLimitsPayload,
  defaultLimitPlaceholder,
  emptyLimitsDraft,
  hasLimitOverride,
  overrideCountNote,
  parseLimit,
  parseOverride,
  userLimitsDraft,
  userLimitsPayload,
} from './adminLimits.js';

describe('parseLimit', () => {
  it('takes whole numbers 0–1000', () => {
    expect(parseLimit('0', 'X')).toBe(0);
    expect(parseLimit('1000', 'X')).toBe(1000);
    expect(() => parseLimit('', 'Trading accounts')).toThrow('Trading accounts must be a whole number between 0 and 1000.');
    expect(() => parseLimit('2.5', 'X')).toThrow();
    expect(() => parseLimit('1001', 'X')).toThrow();
    expect(() => parseLimit('-1', 'X')).toThrow();
  });
});

describe('parseOverride', () => {
  it('treats blank as the platform default', () => {
    expect(parseOverride('', 'X')).toBeNull();
    expect(parseOverride('  ', 'X')).toBeNull();
    expect(parseOverride('7', 'X')).toBe(7);
    expect(() => parseOverride('abc', 'Backtesting strategies')).toThrow('Backtesting strategies must be blank or a whole number between 0 and 1000.');
  });
});

describe('drafts and payloads', () => {
  it('fills the forms', () => {
    expect(emptyLimitsDraft()).toEqual({ maxTradingAccounts: '', maxBacktests: '' });
    expect(appLimitsDraft({ maxTradingAccounts: 2, maxBacktests: 3 })).toEqual({ maxTradingAccounts: '2', maxBacktests: '3' });
    expect(userLimitsDraft({ max_trading_accounts_override: 0, max_backtests_override: null })).toEqual({ maxTradingAccounts: '0', maxBacktests: '' });
    expect(userLimitsDraft(undefined)).toEqual({ maxTradingAccounts: '', maxBacktests: '' });
  });

  it('builds the payloads', () => {
    expect(appLimitsPayload({ maxTradingAccounts: '4', maxBacktests: '6' })).toEqual({ maxTradingAccounts: 4, maxBacktests: 6 });
    expect(() => appLimitsPayload({ maxTradingAccounts: '4', maxBacktests: '' })).toThrow('Backtesting strategies');
    expect(userLimitsPayload({ maxTradingAccounts: '', maxBacktests: '9' })).toEqual({ maxTradingAccounts: null, maxBacktests: 9 });
    expect(RESET_LIMITS).toEqual({ maxTradingAccounts: null, maxBacktests: null });
  });
});

describe('labels', () => {
  it('words the override note and placeholders', () => {
    expect(overrideCountNote(0)).toBe('');
    expect(overrideCountNote(1)).toBe(' 1 user has a custom limit.');
    expect(overrideCountNote(3)).toBe(' 3 users have a custom limit.');
    expect(defaultLimitPlaceholder({ maxBacktests: 5 }, 'maxBacktests')).toBe('Default (5)');
    expect(defaultLimitPlaceholder(null, 'maxBacktests')).toBe('Default');
    expect(hasLimitOverride({ max_backtests_override: 0 })).toBe(true);
    expect(hasLimitOverride({ max_trading_accounts_override: null })).toBe(false);
    expect(hasLimitOverride(undefined)).toBe(false);
  });
});
