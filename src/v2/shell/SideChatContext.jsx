import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { coachAccountId, formatSignedUsd } from '../../lib/coachView';

const SideChatContext = createContext(null);

export function buildTradeQuestion(trade) {
  if (!trade) return '';
  const day = String(trade.date || '').slice(0, 10);
  const symbol = trade.symbol || 'this';
  const dir = trade.direction ? ` ${String(trade.direction).toLowerCase()}` : '';
  const pnl = Number.isFinite(Number(trade.pnl_usd)) ? formatSignedUsd(trade.pnl_usd) : null;
  const rVal = Number(trade.r_value);
  const rPart = Number.isFinite(rVal) && rVal !== 0 ? `${rVal > 0 ? '+' : ''}${rVal.toFixed(2)}R` : null;
  const metrics = [pnl, rPart].filter(Boolean).join(', ');
  return `Review my ${day} ${symbol}${dir} trade${metrics ? ` (${metrics})` : ''}: what execution or risk lesson should I take from it?`;
}

export function SideChatProvider({ children }) {
  const { viewMode, activeAccountId, tradingAccounts } = useAppData();
  const [open, setOpen] = useState(false);
  const [pickedAccountId, setPickedAccountId] = useState(null);
  const [thread, setThread] = useState(null);
  const [latestDebrief, setLatestDebrief] = useState(null);
  const [queuedPrompt, setQueuedPrompt] = useState(null);
  const [focusChat, setFocusChat] = useState(false);

  const accountId = useMemo(
    () => coachAccountId({ viewMode, activeAccountId, accounts: tradingAccounts, picked: pickedAccountId }),
    [viewMode, activeAccountId, tradingAccounts, pickedAccountId],
  );
  const account = useMemo(
    () => tradingAccounts.find((a) => a.id === accountId) || null,
    [tradingAccounts, accountId],
  );
  const activeThread = thread && thread.account_id === accountId ? thread : null;
  const activeLatest = latestDebrief && latestDebrief.account_id === accountId ? latestDebrief : null;

  const openChat = useCallback((opts = {}) => {
    if (opts.accountId) setPickedAccountId(opts.accountId);
    if ('thread' in opts) setThread(opts.thread || null);
    if (opts.prompt) {
      setThread(null);
      setQueuedPrompt({ id: Date.now(), text: opts.prompt });
    }
    setOpen(true);
    setFocusChat(true);
  }, []);

  const closeChat = useCallback(() => {
    setOpen(false);
    setFocusChat(false);
  }, []);

  const toggleChat = useCallback(() => {
    setOpen((prev) => {
      const next = !prev;
      setFocusChat(next);
      return next;
    });
  }, []);

  const askAboutTrade = useCallback((trade) => {
    const prompt = buildTradeQuestion(trade);
    if (!prompt) return;
    openChat({
      accountId: trade.account_id || undefined,
      thread: null,
      prompt,
    });
  }, [openChat]);

  const consumePrompt = useCallback(() => setQueuedPrompt(null), []);
  const markFocused = useCallback(() => setFocusChat(false), []);

  // Global Cmd+J / Ctrl+J shortcut to toggle AI Advisor side-chat from any page.
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleChat();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleChat]);

  const value = useMemo(() => ({
    open,
    accountId,
    account,
    pickedAccountId,
    canPickAccount: viewMode !== 'account' && tradingAccounts.length > 1,
    accounts: tradingAccounts,
    thread: activeThread,
    latestDebrief: activeLatest,
    queuedPrompt,
    focusChat,
    openChat,
    closeChat,
    toggleChat,
    setThread,
    setScopeAccount: setPickedAccountId,
    setLatestDebrief,
    askAboutTrade,
    consumePrompt,
    markFocused,
  }), [
    open, accountId, account, pickedAccountId, viewMode, tradingAccounts,
    activeThread, activeLatest, queuedPrompt, focusChat,
    openChat, closeChat, toggleChat, askAboutTrade, consumePrompt, markFocused,
  ]);

  return <SideChatContext.Provider value={value}>{children}</SideChatContext.Provider>;
}

export function useSideChat() {
  return useContext(SideChatContext);
}
