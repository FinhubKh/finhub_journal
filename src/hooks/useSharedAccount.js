import { useEffect, useState } from 'react';
import { fetchPublishedTradingAccount } from '../api/share';
import { getSession, subscribeAuth } from '../api/auth';
import { avgLossOf, sharePage } from '../lib/shareView';

/**
 * A published trading account by share token. Guests get a 3-trade teaser; signed-in users get
 * up to 500 trades. Re-fetches when the token or sign-in state changes. Shared by classic and v2.
 */
export function useSharedAccount(token) {
  const [isLoggedIn, setIsLoggedIn] = useState(() => !!getSession());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);

  useEffect(() => subscribeAuth(() => setIsLoggedIn(!!getSession())), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPage(1);
    fetchPublishedTradingAccount(token, { limit: isLoggedIn ? 500 : 3 })
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setData(null);
          setError('This share link is invalid or the account is no longer public.');
          return;
        }
        setData(payload);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || 'Could not load this shared account.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, isLoggedIn]);

  const trades = data?.trades ?? [];
  const stats = data?.stats ?? null;
  const paging = sharePage(trades, page);

  return {
    isLoggedIn,
    loading,
    error,
    data,
    account: data?.account ?? null,
    owner: data?.owner ?? null,
    trades,
    daily: data?.daily ?? [],
    stats,
    tradeCount: data?.tradeCount ?? trades.length,
    tradesCapped: Boolean(data?.tradesCapped),
    avgLoss: Number(stats?.avgLoss) || avgLossOf(trades),
    page: paging.pageSafe,
    setPage,
    ...paging,
  };
}
