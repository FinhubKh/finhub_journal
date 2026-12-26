import { useNavigate } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useAppPath } from '../context/BasePathContext';
import { accountSwitcherLabel, isAccountSelected } from '../lib/accountSwitcher';

/** Portfolio / account view switching. Opening and closing the popover is the component's job. */
export function useAccountSwitcher() {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { tradingAccounts, viewMode, activeAccountId, activeAccount, setViewMode, setActiveAccountId } = useAppData();
  const { isPortfolio, title, subtitle } = accountSwitcherLabel(viewMode, activeAccount);

  return {
    tradingAccounts,
    activeAccount,
    isPortfolio,
    title,
    subtitle,
    isSelected: (id) => isAccountSelected(viewMode, activeAccountId, id),
    pickPortfolio: () => setViewMode('portfolio'),
    pickAccount: (id) => setActiveAccountId(id),
    manageAccounts: () => navigate(appPath('/dashboard/accounts')),
  };
}
