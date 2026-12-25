import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const TradeModalContext = createContext(null);

export function TradeModalProvider({ children }) {
  const [state, setState] = useState({ trade: null, list: null });

  const open = useCallback((t, list = null) => {
    setState({ trade: t || null, list: Array.isArray(list) && list.length > 1 ? list : null });
  }, []);

  const close = useCallback(() => {
    setState({ trade: null, list: null });
  }, []);

  const { trade, list } = state;
  const index = useMemo(() => {
    if (!trade || !list) return -1;
    return list.findIndex((item) => item?.id === trade.id);
  }, [trade, list]);

  const total = index >= 0 ? list.length : 0;
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < list.length - 1;

  const goPrev = useCallback(() => {
    setState((prev) => {
      if (!prev.trade || !prev.list) return prev;
      const idx = prev.list.findIndex((item) => item?.id === prev.trade.id);
      if (idx <= 0) return prev;
      return { ...prev, trade: prev.list[idx - 1] };
    });
  }, []);

  const goNext = useCallback(() => {
    setState((prev) => {
      if (!prev.trade || !prev.list) return prev;
      const idx = prev.list.findIndex((item) => item?.id === prev.trade.id);
      if (idx < 0 || idx >= prev.list.length - 1) return prev;
      return { ...prev, trade: prev.list[idx + 1] };
    });
  }, []);

  const patchTrade = useCallback((id, patch) => {
    if (!id || !patch) return;
    setState((prev) => {
      const nextTrade = prev.trade?.id === id ? { ...prev.trade, ...patch } : prev.trade;
      const nextList = prev.list
        ? prev.list.map((item) => (item?.id === id ? { ...item, ...patch } : item))
        : null;
      return { trade: nextTrade, list: nextList };
    });
  }, []);

  const value = useMemo(() => ({
    trade,
    index,
    total,
    hasPrev,
    hasNext,
    open,
    close,
    goPrev,
    goNext,
    patchTrade,
  }), [trade, index, total, hasPrev, hasNext, open, close, goPrev, goNext, patchTrade]);

  return (
    <TradeModalContext.Provider value={value}>
      {children}
    </TradeModalContext.Provider>
  );
}

export function useTradeModal() {
  const ctx = useContext(TradeModalContext);
  if (!ctx) throw new Error('useTradeModal must be used within TradeModalProvider');
  return ctx;
}
