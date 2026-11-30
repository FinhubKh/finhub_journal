import { useCallback, useEffect, useState } from 'react';
import { fetchTradesPage } from '../api';
import { fetchCoverImagesByTradeIds } from '../api/tradeImages';
import { useAppData } from '../context/AppDataContext';
import { pageInfo } from '../lib/tradeLogView';

export const JOURNAL_BOOK_PAGE_SIZE = 12;

/**
 * Manual journal entries for Journal Book: trades with source=manual for the current
 * account (or whole portfolio), plus the first screenshot cover for each card.
 */
export function useJournalBook() {
  const {
    viewMode,
    activeAccount,
    activeAccountId,
    refreshTrades,
    tradesEpoch,
  } = useAppData();

  const [page, setPage] = useState(1);
  const [trades, setTrades] = useState([]);
  const [covers, setCovers] = useState({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const scopedAccountId = viewMode === 'account' ? (activeAccountId || activeAccount?.id || '') : '';
  const { totalPages, pageSafe, pageStart, pageEnd } = pageInfo(total, page, JOURNAL_BOOK_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [viewMode, scopedAccountId]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const { trades: next, total: nextTotal } = await fetchTradesPage({
          accountId: scopedAccountId || undefined,
          source: 'manual',
          page: pageSafe,
          pageSize: JOURNAL_BOOK_PAGE_SIZE,
        });
        if (cancelled) return;
        setTrades(next);
        setTotal(nextTotal);
        const nextCovers = await fetchCoverImagesByTradeIds(next.map((t) => t.id));
        if (!cancelled) setCovers(nextCovers);
      } catch {
        if (!cancelled) {
          setTrades([]);
          setCovers({});
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [scopedAccountId, pageSafe, tradesEpoch]);

  const reload = useCallback(async () => {
    await refreshTrades();
  }, [refreshTrades]);

  const goToPage = useCallback((next) => {
    setPage(Math.min(Math.max(1, next), totalPages));
  }, [totalPages]);

  return {
    trades,
    covers,
    total,
    loading,
    page: pageSafe,
    totalPages,
    pageStart,
    pageEnd,
    pageSize: JOURNAL_BOOK_PAGE_SIZE,
    goToPage,
    reload,
  };
}
