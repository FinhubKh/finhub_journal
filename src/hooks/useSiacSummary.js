import { useMemo } from 'react';
import { siacEligibilityView, siacPortfolioRows, siacRefreshKey } from '../lib/siacView';
import { useSiacConfig } from './useSiacConfig';
import { useSiacRefresh } from './useSiacRefresh';

const UNCONFIGURED = { status: 'unconfigured', rules: [], awaitingMetrics: false };

/**
 * Overview SIAC summary. Pass `accounts` for the portfolio list, or `account` for one account's
 * checklist. Accounts in view without a stored snapshot are refreshed first (errors stay quiet:
 * the account page shows them).
 */
export function useSiacSummary({ account, accounts, onChanged }) {
  const config = useSiacConfig();
  const isPortfolio = Array.isArray(accounts);
  const inView = isPortfolio ? accounts : [account].filter(Boolean);
  const refreshing = useSiacRefresh(inView, siacRefreshKey(inView), { onChanged });

  const view = useMemo(
    () => (isPortfolio || !account ? UNCONFIGURED : siacEligibilityView({ account, config })),
    [account, isPortfolio, config],
  );
  const portfolioRows = useMemo(() => (isPortfolio ? siacPortfolioRows(accounts) : []), [accounts, isPortfolio]);

  return { isPortfolio, ...view, labels: config.rule_labels, refreshing, portfolioRows };
}
