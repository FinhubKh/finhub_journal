import { useEffect, useState } from 'react';
import { fetchTradeExtremes } from '../api/journal';

const EMPTY = { bestTrade: 0, worstTrade: 0 };

/** Best / worst single-trade PnL for one account (or the whole portfolio when accountId is null). */
export function useTradeExtremes(accountId, tradingAccounts, epoch) {
  const [extremes, setExtremes] = useState(EMPTY);

  useEffect(() => {
    let cancelled = false;
    fetchTradeExtremes(accountId, { accounts: tradingAccounts })
      .then((next) => {
        if (!cancelled) setExtremes(next);
      })
      .catch(() => {
        if (!cancelled) setExtremes(EMPTY);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, tradingAccounts, epoch]);

  return extremes;
}
