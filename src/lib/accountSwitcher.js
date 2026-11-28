import { accountTypeLabel } from './accounts.js';

/** The fixed first option of the switcher. */
export const PORTFOLIO_OPTION = Object.freeze({ title: 'Portfolio', subtitle: 'All accounts combined' });

/** What the switcher's trigger shows for the current view. */
export function accountSwitcherLabel(viewMode, activeAccount) {
  const isPortfolio = viewMode === 'portfolio';
  let subtitle = null;
  if (isPortfolio) subtitle = 'All accounts';
  else if (activeAccount) subtitle = accountTypeLabel(activeAccount.account_type);
  return {
    isPortfolio,
    title: isPortfolio ? 'Portfolio' : activeAccount?.name || 'Account',
    subtitle,
  };
}

/** True when `id` is the account being viewed (never in portfolio view). */
export function isAccountSelected(viewMode, activeAccountId, id) {
  return viewMode !== 'portfolio' && activeAccountId === id;
}
