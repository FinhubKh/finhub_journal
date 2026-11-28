import { useNavigate } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useAppPath } from '../context/BasePathContext';
import { riskStatusPillLabel, splitPillText } from '../lib/riskPill';

/**
 * SIAC status of the viewed account, or null in portfolio view. `open()` runs `onClick` when one
 * is given, else goes to the account's page.
 */
export function useRiskPill(onClick) {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { viewMode, activeAccount } = useAppData();

  if (viewMode !== 'account' || !activeAccount) return null;

  const { tone, text } = riskStatusPillLabel(activeAccount);
  const [primary, secondary] = splitPillText(text);
  return {
    tone,
    text,
    primary,
    secondary,
    open: () => {
      if (typeof onClick === 'function') {
        onClick();
        return;
      }
      navigate(appPath(`/dashboard/accounts/${activeAccount.id}`));
    },
  };
}
