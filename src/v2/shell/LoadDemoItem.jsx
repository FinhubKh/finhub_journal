import { useState } from 'react';
import { toast } from 'react-toastify';
import { LuDatabase } from 'react-icons/lu';
import { insertTradingAccount, insertTrades } from '../../api';
import { useAppData } from '../../context/AppDataContext';
import { useDialog } from '../../context/DialogContext';
import { ACCOUNT_COLORS } from '../../lib/accounts';
import { DEMO_ACCOUNT_NAME, DEMO_COPY, buildDemoTrades, demoAccountBody } from '../../lib/demoData';
import { MenuItem } from '../ui/Menu';

/**
 * Admin-only account menu item: creates the "Demo" account with sample trades under the
 * admin's own login (their own RLS rows), so the trader dashboard has data to look at.
 */
export default function LoadDemoItem() {
  const { tradingAccounts, refreshTradingAccounts, refreshTrades, setActiveAccountId } = useAppData();
  const { alert, confirm } = useDialog();
  const [busy, setBusy] = useState(false);

  async function load() {
    if (busy) return;
    if (tradingAccounts.some((a) => a.name === DEMO_ACCOUNT_NAME)) {
      await alert({ title: DEMO_COPY.menu, message: DEMO_COPY.exists });
      return;
    }
    const ok = await confirm({
      title: DEMO_COPY.confirmTitle,
      message: DEMO_COPY.confirmMessage,
      confirmLabel: DEMO_COPY.confirmLabel,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const color = ACCOUNT_COLORS[tradingAccounts.length % ACCOUNT_COLORS.length];
      const [account] = await insertTradingAccount(demoAccountBody(tradingAccounts.length, color));
      await insertTrades(buildDemoTrades(account));
      await refreshTradingAccounts();
      await refreshTrades();
      setActiveAccountId(account.id);
      toast.success('Demo data loaded');
    } catch (e) {
      await alert({ title: 'Error', message: e?.message || DEMO_COPY.failed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <MenuItem icon={<LuDatabase aria-hidden="true" />} onClick={load} disabled={busy}>
      {DEMO_COPY.menu}
    </MenuItem>
  );
}
