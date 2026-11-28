import { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { refreshAccountRiskEligibility, updateTradingAccount } from '../api';
import { normalizeRiskTrack } from '../lib/accounts';
import { SIAC_COPY, nextRiskTrack, riskTrackToast, siacEligibilityView } from '../lib/siacView';
import { useSiacConfig } from './useSiacConfig';
import { useSiacRefresh } from './useSiacRefresh';

const NO_TRADES = [];

/**
 * SIAC eligibility of one account: status, rules, the Master / EA track picker and its save.
 * `trades` (optional) evaluates locally; without them the stored snapshot is shown.
 */
export function useRiskEligibility({ account, trades = NO_TRADES, daily, maxDd = 0, onChanged }) {
  const config = useSiacConfig();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const refreshing = useSiacRefresh(
    account ? [account] : [],
    `${account?.id || ''}:${account?.risk_track || ''}`,
    { onChanged, onError: (err) => setMsg(err?.message || SIAC_COPY.refreshFailed) },
  );

  const view = useMemo(
    () => siacEligibilityView({ account, trades, daily, maxDd, config }),
    [account, trades, daily, maxDd, config],
  );

  async function changeTrack(value) {
    if (!account?.id) return;
    const risk_track = nextRiskTrack(value, account);
    if (risk_track === undefined) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateTradingAccount(account.id, { risk_track });
      await refreshAccountRiskEligibility([account.id]);
      await onChanged?.();
      toast.success(riskTrackToast(risk_track));
    } catch (err) {
      setMsg(err?.message || SIAC_COPY.trackFailed);
    } finally {
      setBusy(false);
    }
  }

  return {
    ...view,
    labels: config.rule_labels,
    trackValue: normalizeRiskTrack(account?.risk_track) || '',
    refreshing,
    busy,
    msg,
    changeTrack,
  };
}
