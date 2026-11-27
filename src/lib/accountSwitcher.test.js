import { describe, expect, it } from 'vitest';
import { PORTFOLIO_OPTION, accountSwitcherLabel, isAccountSelected } from './accountSwitcher.js';

describe('accountSwitcherLabel', () => {
  it('names the portfolio view', () => {
    expect(accountSwitcherLabel('portfolio', { name: 'Gold' })).toEqual({
      isPortfolio: true, title: 'Portfolio', subtitle: 'All accounts',
    });
  });

  it('names a single account with its type', () => {
    expect(accountSwitcherLabel('account', { name: 'Gold', account_type: 'prop' })).toEqual({
      isPortfolio: false, title: 'Gold', subtitle: 'Prop / Challenge',
    });
  });

  it('falls back while the account is missing', () => {
    expect(accountSwitcherLabel('account', null)).toEqual({ isPortfolio: false, title: 'Account', subtitle: null });
  });
});

describe('isAccountSelected', () => {
  it('only matches in account view', () => {
    expect(isAccountSelected('account', 'a', 'a')).toBe(true);
    expect(isAccountSelected('account', 'a', 'b')).toBe(false);
    expect(isAccountSelected('portfolio', 'a', 'a')).toBe(false);
  });
});

describe('PORTFOLIO_OPTION', () => {
  it('keeps the classic wording', () => {
    expect(PORTFOLIO_OPTION).toEqual({ title: 'Portfolio', subtitle: 'All accounts combined' });
  });
});
