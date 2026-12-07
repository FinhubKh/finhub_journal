import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteTrade,
  fetchCashflows,
  fetchTradesPage,
  fetchUnannotatedCount,
  TRADE_PAGE_SIZE,
} from '../api';
import { useAppData } from '../context/AppDataContext';
import { useDialog } from '../context/DialogContext';
import { CASHFLOW_RESULTS, TRADE_RESULTS, mergeCashflowsIntoPage } from '../lib/tradeLog';
import { LOG_EMPTY_FILTERS, hasActiveFilters, orderedDateRange, pageInfo, rowNounFor } from '../lib/tradeLogView';

/**
 * Trade-log state and data loading, shared by classic TradeList and the v2 Log page:
 * filters, paging, trades + cashflows for the current scope, "need review" count,
 * account switching and trade deletion (with confirmation).
 */
export function useTradeLog() {
  const {
    viewMode,
    activeAccount,
    activeAccountId,
    tradingAccounts,
    setViewMode,
    setActiveAccountId,
    refreshTrades,
    tradesEpoch,
    journalStats,
  } = useAppData();
  const { alert, confirm } = useDialog();

  const [filters, setFilters] = useState(LOG_EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageTrades, setPageTrades] = useState([]);
  const [cashflows, setCashflows] = useState([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [unannotatedCount, setUnannotatedCount] = useState(0);
  // The query the current total was counted for: paging through it skips the count.
  const countedKeyRef = useRef(null);

  const setFilter = useCallback((key, value) => setFilters((f) => ({ ...f, [key]: value })), []);
  const clearFilters = useCallback(() => setFilters(LOG_EMPTY_FILTERS), []);

  const accountValue = viewMode === 'portfolio' ? 'portfolio' : (activeAccount?.id || '');
  const accountOptions = useMemo(
    () => [
      { value: 'portfolio', label: 'All accounts' },
      ...tradingAccounts.map((a) => ({ value: a.id, label: a.name })),
    ],
    [tradingAccounts],
  );
  const setAccount = useCallback((value) => {
    if (value === 'portfolio') setViewMode('portfolio');
    else setActiveAccountId(value);
  }, [setViewMode, setActiveAccountId]);

  const scopedAccountId = viewMode === 'account' ? (activeAccountId || activeAccount?.id || '') : '';
  const { totalPages, pageSafe, pageStart, pageEnd } = pageInfo(total, page, TRADE_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [filters, viewMode, scopedAccountId]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const isCashFilter = CASHFLOW_RESULTS.has(filters.result);
  const isTradeResult = TRADE_RESULTS.has(filters.result);

  useEffect(() => {
    let cancelled = false;
    setListLoading(true);
    // A reversed From/To (mid-edit) queries as the ordered range instead of matching nothing.
    const range = orderedDateRange(filters.from, filters.to);
    (async () => {
      try {
        if (isCashFilter) {
          const { cashflows: nextCash, total: nextTotal } = await fetchCashflows({
            accountId: scopedAccountId || undefined,
            from: range.from || undefined,
            to: range.to || undefined,
            opType: filters.result,
            page: pageSafe,
            pageSize: TRADE_PAGE_SIZE,
          });
          if (cancelled) return;
          countedKeyRef.current = null;
          setPageTrades([]);
          setCashflows(nextCash);
          setTotal(nextTotal);
          return;
        }

        const countKey = JSON.stringify([filters, scopedAccountId, tradesEpoch]);
        const withCount = countedKeyRef.current !== countKey;
        const [{ trades, total: nextTotal }, cashResult] = await Promise.all([
          fetchTradesPage({
            accountId: scopedAccountId || undefined,
            result: isTradeResult ? filters.result : undefined,
            session: filters.session || undefined,
            from: range.from || undefined,
            to: range.to || undefined,
            page: pageSafe,
            pageSize: TRADE_PAGE_SIZE,
            withCount,
          }),
          isTradeResult || filters.session
            ? Promise.resolve({ cashflows: [] })
            : fetchCashflows({
                accountId: scopedAccountId || undefined,
                from: range.from || undefined,
                to: range.to || undefined,
              }),
        ]);
        if (cancelled) return;
        setPageTrades(trades);
        setCashflows(cashResult.cashflows || []);
        if (nextTotal != null) {
          countedKeyRef.current = countKey;
          setTotal(nextTotal);
        }
      } catch {
        countedKeyRef.current = null;
        if (!cancelled) {
          setPageTrades([]);
          setCashflows([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setListLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [filters, scopedAccountId, pageSafe, tradesEpoch, isCashFilter, isTradeResult]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const count = await fetchUnannotatedCount(scopedAccountId || undefined);
        if (!cancelled) setUnannotatedCount(count);
      } catch {
        if (!cancelled) setUnannotatedCount(0);
      }
    })();
    return () => { cancelled = true; };
  }, [scopedAccountId, tradesEpoch]);

  const hideCash = Boolean(isTradeResult || filters.session);
  const rows = useMemo(
    () => mergeCashflowsIntoPage(pageTrades, cashflows, {
      pageSafe,
      totalPages,
      hideCash,
      cashOnly: isCashFilter,
    }),
    [pageTrades, cashflows, pageSafe, totalPages, hideCash, isCashFilter],
  );

  const goToPage = useCallback((n) => setPage(Math.min(Math.max(1, n), totalPages)), [totalPages]);

  /** Asks for confirmation, deletes, refreshes. Resolves true when the trade was deleted. */
  const removeTrade = useCallback(async (id) => {
    const ok = await confirm({
      title: 'Delete trade?',
      message: 'This trade will be removed from your journal permanently.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return false;
    try {
      await deleteTrade(id);
      await refreshTrades();
      return true;
    } catch {
      await alert({ title: 'Error', message: 'Could not delete trade.' });
      return false;
    }
  }, [confirm, alert, refreshTrades]);

  return {
    filters,
    setFilter,
    clearFilters,
    hasFilters: hasActiveFilters(filters),
    isCashFilter,
    accountValue,
    accountOptions,
    setAccount,
    page: pageSafe,
    totalPages,
    pageStart,
    pageEnd,
    pageSize: TRADE_PAGE_SIZE,
    goToPage,
    total,
    listLoading,
    rows,
    noun: rowNounFor(filters.result),
    unannotatedCount,
    unfilteredTotal: journalStats?.total || 0,
    removeTrade,
  };
}
