import { useCallback, useState } from 'react';
import { toast } from 'react-toastify';
import { useDialog } from '../context/DialogContext';
import { formatLocalDate } from '../lib/compounding/calendarPnL';
import { CLEAR_TRADES_PROMPT, DEFAULT_PLAN_TAB } from '../lib/compounding/planView';
import { useCompoundingAccount } from './useCompoundingAccount';

/**
 * One compounding plan: its data (useCompoundingAccount), the open tab, the date new results
 * are logged for, and "Clear trades" (confirm, then delete; a failure toasts).
 * Classic (CompoundingAccountView) and v2 (PlanView) share it.
 */
export function usePlanView(accountId) {
  const { confirm } = useDialog();
  const data = useCompoundingAccount(accountId);
  const [activeTab, setActiveTab] = useState(DEFAULT_PLAN_TAB);
  const [selectedLogDate, setSelectedLogDate] = useState(() => formatLocalDate(new Date()));
  const { clearAllTrades } = data;

  const clearTrades = useCallback(async () => {
    const ok = await confirm(CLEAR_TRADES_PROMPT);
    if (!ok) return;
    try {
      await clearAllTrades();
    } catch (e) {
      toast.error(e?.message || 'Failed to clear trades');
    }
  }, [confirm, clearAllTrades]);

  return { ...data, activeTab, setActiveTab, selectedLogDate, setSelectedLogDate, clearTrades };
}
