import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { getUserId } from '../../../api/auth';
import { getPreSessionBrief } from '../../../api/coach';
import {
  cancelTerminalOrder,
  closeTerminalPosition,
  createTerminalAccount,
  deleteTerminalAccount,
  getTerminalHealth,
  getTerminalSymbolSpec,
  listTerminalAccounts,
  listTradeExecutions,
  lockTerminalSession,
  modifyTerminalPosition,
  placeTerminalOrder,
  resolveTerminalWsUrl,
  unlockTerminalSession,
} from '../../../api/terminal';
import useCopyTrader from './useCopyTrader';

const SESSION_STORAGE_KEY = 'finhub:mt5_terminal_session_v1';

/** Read per-tab ephemeral session handle (NEVER contains any password). */
function readStoredSession() {
  try {
    const uid = getUserId();
    if (!uid || typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || parsed.userId !== uid) return null;
    return {
      token: String(parsed.token),
      terminalAccountId: String(parsed.terminalAccountId || ''),
      accountName: String(parsed.accountName || ''),
      login: parsed.login || '',
      server: String(parsed.server || ''),
      tradeMode: String(parsed.tradeMode || 'unknown'),
    };
  } catch {
    return null;
  }
}

function writeStoredSession(sess) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!sess?.token) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const uid = getUserId();
    if (!uid) return;
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        userId: uid,
        token: sess.token,
        terminalAccountId: sess.terminalAccountId || '',
        accountName: sess.accountName || '',
        login: sess.login || '',
        server: sess.server || '',
        tradeMode: sess.tradeMode || 'unknown',
      }),
    );
  } catch {
    /* private mode / quota */
  }
}

/**
 * Live MT5 trading session + standalone MT5 Trade Account controller.
 * - Standalone terminal accounts live in public.terminal_accounts (separate from Journal accounts).
 * - Master passwords are sent once to POST /terminal/session/unlock and NEVER stored anywhere.
 * - Only the short-lived random session_token handle is kept in per-tab sessionStorage so page
 *   refreshes and in-app navigation reconnect instantly without re-entering the password.
 * - Explicit Lock or 30-min bridge idle timeout terminates the isolated MT5 trade slot.
 */
export default function useTradingTerminal({ symbolId, newsBriefAccountId = '' }) {
  const [terminalAccounts, setTerminalAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [session, setSessionState] = useState(() => readStoredSession()); // { token, terminalAccountId, accountName, login, server, tradeMode }
  const restoredOnMountRef = useRef(Boolean(session?.token));
  const [poolHealth, setPoolHealth] = useState(null);
  const [wsStatus, setWsStatus] = useState('idle'); // idle | connecting | live | reconnecting
  const [account, setAccount] = useState(null);
  const [positions, setPositions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [quote, setQuote] = useState(null);
  const [spec, setSpec] = useState(null);
  const [executions, setExecutions] = useState([]);
  const [brief, setBrief] = useState(null);
  const [busyAction, setBusyAction] = useState('');

  const setSession = useCallback((next) => {
    setSessionState(next);
    writeStoredSession(next);
  }, []);

  const wsRef = useRef(null);
  const sessionRef = useRef(null);
  const symbolRef = useRef(symbolId);
  const poolHealthRef = useRef(poolHealth);
  const accountRef = useRef(account);
  const specRef = useRef(spec);
  const positionsRef = useRef(positions);
  sessionRef.current = session;
  symbolRef.current = symbolId;
  poolHealthRef.current = poolHealth;
  accountRef.current = account;
  specRef.current = spec;
  positionsRef.current = positions;

  const copier = useCopyTrader();

  const refreshHealth = useCallback(async () => {
    const h = await getTerminalHealth();
    setPoolHealth(h);
    return h;
  }, []);

  const refreshTerminalAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const rows = await listTerminalAccounts();
      setTerminalAccounts(rows);
      return rows;
    } catch {
      return [];
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void refreshTerminalAccounts();
  }, [refreshHealth, refreshTerminalAccounts]);

  const refreshExecutions = useCallback(async (termAccId) => {
    const targetId = termAccId || sessionRef.current?.terminalAccountId;
    if (!targetId) return;
    try {
      const rows = await listTradeExecutions(targetId, 40);
      setExecutions(rows);
    } catch {
      /* ignore audit fetch failures */
    }
  }, []);

  const clearLocalState = useCallback(() => {
    setSession(null);
    setWsStatus('idle');
    setAccount(null);
    setPositions([]);
    setOrders([]);
    setQuote(null);
    setSpec(null);
    setExecutions([]);
    setBusyAction('');
  }, [setSession]);

  const requestWsRefresh = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'refresh' }));
      } catch {
        /* ignore */
      }
    }
  }, []);

  // Load execution audit for the connected standalone terminal account
  useEffect(() => {
    if (!session?.terminalAccountId) return;
    void refreshExecutions(session.terminalAccountId);
  }, [session?.terminalAccountId, refreshExecutions]);

  // Optional Risk Shield news blackouts (uses default advisor account only for macro calendar feed)
  useEffect(() => {
    if (!session?.token || !newsBriefAccountId) {
      setBrief(null);
      return undefined;
    }
    let cancelled = false;
    getPreSessionBrief(newsBriefAccountId)
      .then((b) => {
        if (!cancelled) setBrief(b);
      })
      .catch(() => {
        if (!cancelled) setBrief(null);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.token, newsBriefAccountId]);

  // Live WebSocket snapshot stream (account, positions, orders, quote, symbol spec)
  useEffect(() => {
    const token = session?.token;
    if (!token) return undefined;

    let cancelled = false;
    let reconnectTimer = null;
    let attempt = 0;

    function connect() {
      if (cancelled) return;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(resolveTerminalWsUrl(token, symbolRef.current));
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        setWsStatus('live');
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        let msg = null;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg?.type === 'snapshot') {
          restoredOnMountRef.current = false;
          if (msg.account) setAccount(msg.account);
          setPositions(Array.isArray(msg.positions) ? msg.positions : []);
          setOrders(Array.isArray(msg.orders) ? msg.orders : []);
          setQuote(msg.quote || null);
          if (msg.spec) setSpec(msg.spec);
          setWsStatus('live');
        } else if (msg?.type === 'session_expired') {
          const wasStaleRestore = restoredOnMountRef.current;
          restoredOnMountRef.current = false;
          if (!wasStaleRestore) {
            toast.info(msg.message || 'MT5 trading session expired. Unlock again to continue trading.');
          }
          ws.close();
          clearLocalState();
          void refreshHealth();
        }
      };

      ws.onclose = (ev) => {
        if (wsRef.current === ws) wsRef.current = null;
        if (cancelled) return;
        if (ev.code === 4401 || ev.code === 1008) {
          clearLocalState();
          void refreshHealth();
          return;
        }
        attempt += 1;
        setWsStatus('reconnecting');
        const delay = Math.min(4000, 600 * attempt);
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        /* onclose handles reconnect */
      };
    }

    connect();

    return () => {
      cancelled = true;
      window.clearTimeout(reconnectTimer);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
    };
  }, [session?.token, clearLocalState, refreshHealth]);

  // Push symbol switch over live WebSocket + immediately fetch broker symbol spec
  useEffect(() => {
    const token = session?.token;
    if (!token || !symbolId) return undefined;
    setSpec(null);
    setQuote(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'symbol', symbol: symbolId }));
      } catch {
        /* ignore */
      }
    }
    let cancelled = false;
    getTerminalSymbolSpec(token, symbolId)
      .then((res) => {
        if (cancelled || !res) return;
        setSpec(res);
        setQuote({
          symbol: res.requested_symbol,
          broker_symbol: res.broker_symbol,
          bid: res.bid,
          ask: res.ask,
          spread_points: res.spread_points,
          digits: res.digits,
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setQuote({ symbol: symbolId, error: err?.message || `Symbol ${symbolId} unavailable on broker` });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.token, symbolId]);

  const addAccount = useCallback(async ({ label, broker, server, login, accountType }) => {
    const created = await createTerminalAccount({ label, broker, server, login, accountType });
    setTerminalAccounts((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
    toast.success(`Added MT5 Trade Account "${created.label}"`);
    return created;
  }, []);

  const removeAccount = useCallback(async (id) => {
    if (!id) return;
    if (sessionRef.current?.terminalAccountId === id) {
      const tok = sessionRef.current.token;
      clearLocalState();
      if (tok) await lockTerminalSession(tok);
    }
    await deleteTerminalAccount(id);
    setTerminalAccounts((prev) => prev.filter((a) => a.id !== id));
    toast.info('Removed MT5 Trade Account.');
    void refreshHealth();
  }, [clearLocalState, refreshHealth]);

  const unlock = useCallback(async ({ terminalAccountId, masterPassword, login, server, acceptedDisclaimer }) => {
    setBusyAction('unlock');
    const prevSession = sessionRef.current;
    const isSwitchingAccount = Boolean(prevSession?.token && prevSession.terminalAccountId !== terminalAccountId);
    const prevIsCopier = Boolean(prevSession?.terminalAccountId && copier.copierSessions[prevSession.terminalAccountId]);
    const slotsFree = poolHealthRef.current?.available_slots;

    try {
      // If pool is full and the trader is switching from their own active slot, free it first.
      if (isSwitchingAccount && !prevIsCopier && slotsFree === 0) {
        await lockTerminalSession(prevSession.token);
        clearLocalState();
      }

      const res = await unlockTerminalSession({
        terminalAccountId,
        masterPassword,
        login,
        server,
        acceptedDisclaimer,
      });

      // Cleanly release previous account slot if switching while another slot was available.
      if (isSwitchingAccount && !prevIsCopier && slotsFree !== 0 && prevSession?.token) {
        void lockTerminalSession(prevSession.token);
      }
      // If this account previously held a copier session handle, drop the superseded handle.
      copier.dropCopierSession(terminalAccountId);

      const acc = res.account || res.account_info || null;
      restoredOnMountRef.current = false;
      setSession({
        token: res.session_token,
        terminalAccountId,
        accountName: res.account_name || acc?.name || `MT5 ${acc?.login || login}`,
        login: acc?.login || login,
        server: acc?.server || server,
        tradeMode: acc?.trade_mode || 'unknown',
      });
      if (acc) setAccount(acc);
      setPositions([]);
      setOrders([]);
      toast.success(
        `${isSwitchingAccount ? 'Switched to' : 'MT5 Terminal unlocked ·'} ${res.account_name || acc?.server || server} (${String(acc?.trade_mode || 'mt5').toUpperCase()})`,
      );
      void refreshHealth();
      void refreshTerminalAccounts();
      return res;
    } finally {
      setBusyAction('');
    }
  }, [clearLocalState, copier, refreshHealth, refreshTerminalAccounts, setSession]);

  const lock = useCallback(async () => {
    const tok = sessionRef.current?.token;
    clearLocalState();
    if (tok) {
      await lockTerminalSession(tok);
      toast.info('MT5 Trading Terminal locked and session memory wiped.');
      void refreshHealth();
    }
  }, [clearLocalState, refreshHealth]);

  const placeOrder = useCallback(async (payload) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction('order');
    try {
      const res = await placeTerminalOrder(tok, payload);
      const sideLabel = String(payload.side || '').toUpperCase();
      const typeLabel = String(payload.order_type || 'market').toUpperCase();
      toast.success(
        `${sideLabel} ${res.volume || payload.volume} ${res.broker_symbol || payload.symbol} (${typeLabel}) filled${res.price ? ` @ ${res.price}` : ''}`,
      );
      requestWsRefresh();
      void refreshExecutions();
      void copier.mirrorOpenOrder({
        masterAccountId: sessionRef.current?.terminalAccountId,
        masterAccount: accountRef.current,
        masterSpec: specRef.current,
        masterPayload: payload,
        masterResult: res,
      });
      return res;
    } catch (err) {
      toast.error(err?.message || 'Order rejected by broker');
      void refreshExecutions();
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [copier, requestWsRefresh, refreshExecutions]);

  const modifyPosition = useCallback(async (ticket, { sl, tp }) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction(`mod-${ticket}`);
    try {
      const masterPos = positionsRef.current.find((p) => String(p.ticket) === String(ticket)) || null;
      const res = await modifyTerminalPosition(tok, ticket, { sl, tp });
      toast.success(`Updated SL/TP on #${ticket}`);
      requestWsRefresh();
      void refreshExecutions();
      void copier.mirrorModifyPosition({
        masterAccountId: sessionRef.current?.terminalAccountId,
        masterTicket: ticket,
        masterPos,
        sl,
        tp,
      });
      return res;
    } catch (err) {
      toast.error(err?.message || `Could not update #${ticket}`);
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [copier, requestWsRefresh, refreshExecutions]);

  const moveToBreakeven = useCallback(async (pos) => {
    if (!pos?.ticket || !pos?.price_open) return null;
    return modifyPosition(pos.ticket, {
      sl: pos.price_open,
      tp: pos.tp > 0 ? pos.tp : 0,
    });
  }, [modifyPosition]);

  const closePosition = useCallback(async (ticket, { volume } = {}) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction(`close-${ticket}`);
    try {
      const masterPos = positionsRef.current.find((p) => String(p.ticket) === String(ticket)) || null;
      const clientOrderId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `close-${ticket}-${Date.now()}`;
      const res = await closeTerminalPosition(tok, ticket, { volume, clientOrderId });
      toast.success(volume ? `Partially closed ${volume} lots on #${ticket}` : `Closed position #${ticket}`);
      requestWsRefresh();
      void refreshExecutions();
      void copier.mirrorClosePosition({
        masterAccountId: sessionRef.current?.terminalAccountId,
        masterTicket: ticket,
        masterCloseVolume: volume ?? null,
        masterPositionVolume: masterPos?.volume ?? null,
      });
      return res;
    } catch (err) {
      toast.error(err?.message || `Could not close #${ticket}`);
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [copier, requestWsRefresh, refreshExecutions]);

  const cancelOrder = useCallback(async (ticket) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction(`cancel-${ticket}`);
    try {
      const res = await cancelTerminalOrder(tok, ticket);
      toast.success(`Canceled pending order #${ticket}`);
      requestWsRefresh();
      void refreshExecutions();
      void copier.mirrorCancelOrder({
        masterAccountId: sessionRef.current?.terminalAccountId,
        masterTicket: ticket,
      });
      return res;
    } catch (err) {
      toast.error(err?.message || `Could not cancel #${ticket}`);
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [copier, requestWsRefresh, refreshExecutions]);

  const closeAllPositions = useCallback(async (list) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    const targets = Array.isArray(list) ? list : [];
    if (!targets.length) return { closed: 0, failed: 0 };
    setBusyAction('close-all');
    let closed = 0;
    let failed = 0;
    let lastError = '';
    const closedTargets = [];
    try {
      for (const pos of targets) {
        if (!pos?.ticket) continue;
        try {
          const clientOrderId = typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `close-all-${pos.ticket}-${Date.now()}`;
          await closeTerminalPosition(tok, pos.ticket, { clientOrderId });
          closed += 1;
          closedTargets.push(pos);
        } catch (err) {
          failed += 1;
          lastError = err?.message || `Could not close #${pos.ticket}`;
        }
      }
      if (closed > 0 && failed === 0) {
        toast.success(`Closed all ${closed} position${closed === 1 ? '' : 's'}`);
      } else if (closed > 0 && failed > 0) {
        toast.warning(`Closed ${closed} position${closed === 1 ? '' : 's'}; ${failed} failed${lastError ? ` (${lastError})` : ''}`);
      } else if (failed > 0) {
        toast.error(lastError || 'Could not close open positions');
      }
      requestWsRefresh();
      void refreshExecutions();
      if (closedTargets.length > 0) {
        void Promise.allSettled(
          closedTargets.map((pos) => copier.mirrorClosePosition({
            masterAccountId: sessionRef.current?.terminalAccountId,
            masterTicket: pos.ticket,
            masterCloseVolume: null,
            masterPositionVolume: pos.volume ?? null,
            silentToast: true,
          })),
        );
      }
      return { closed, failed };
    } finally {
      setBusyAction('');
    }
  }, [copier, requestWsRefresh, refreshExecutions]);

  const cancelAllOrders = useCallback(async (list) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    const targets = Array.isArray(list) ? list : [];
    if (!targets.length) return { canceled: 0, failed: 0 };
    setBusyAction('cancel-all');
    let canceled = 0;
    let failed = 0;
    let lastError = '';
    const canceledTickets = [];
    try {
      for (const ord of targets) {
        if (!ord?.ticket) continue;
        try {
          await cancelTerminalOrder(tok, ord.ticket);
          canceled += 1;
          canceledTickets.push(ord.ticket);
        } catch (err) {
          failed += 1;
          lastError = err?.message || `Could not cancel #${ord.ticket}`;
        }
      }
      if (canceled > 0 && failed === 0) {
        toast.success(`Canceled all ${canceled} pending order${canceled === 1 ? '' : 's'}`);
      } else if (canceled > 0 && failed > 0) {
        toast.warning(`Canceled ${canceled} order${canceled === 1 ? '' : 's'}; ${failed} failed${lastError ? ` (${lastError})` : ''}`);
      } else if (failed > 0) {
        toast.error(lastError || 'Could not cancel pending orders');
      }
      requestWsRefresh();
      void refreshExecutions();
      if (canceledTickets.length > 0) {
        void Promise.allSettled(
          canceledTickets.map((ticket) => copier.mirrorCancelOrder({
            masterAccountId: sessionRef.current?.terminalAccountId,
            masterTicket: ticket,
            silentToast: true,
          })),
        );
      }
      return { canceled, failed };
    } finally {
      setBusyAction('');
    }
  }, [copier, requestWsRefresh, refreshExecutions]);

  const copyStatus = useMemo(() => {
    const masterId = session?.terminalAccountId;
    if (!masterId) {
      return {
        activeCount: 0,
        lockedCount: 0,
        totalRoutes: 0,
        paused: copier.globalPaused,
        activeNames: [],
        setPaused: copier.setGlobalPaused,
      };
    }
    const accMap = new Map(terminalAccounts.map((a) => [a.id, a]));
    const matching = copier.routes.filter((r) => r.enabled && r.masterAccountId === masterId);
    const activeNames = [];
    let lockedCount = 0;
    for (const r of matching) {
      const cSess = copier.copierSessions[r.copierAccountId];
      if (cSess?.token) {
        activeNames.push(accMap.get(r.copierAccountId)?.label || cSess.accountName || 'Copier');
      } else {
        lockedCount += 1;
      }
    }
    return {
      activeCount: activeNames.length,
      lockedCount,
      totalRoutes: matching.length,
      paused: copier.globalPaused,
      activeNames,
      setPaused: copier.setGlobalPaused,
    };
  }, [session?.terminalAccountId, terminalAccounts, copier.routes, copier.copierSessions, copier.globalPaused, copier.setGlobalPaused]);

  return {
    connected: Boolean(session?.token),
    session,
    terminalAccounts,
    accountsLoading,
    poolHealth,
    wsStatus,
    account,
    positions,
    orders,
    quote,
    spec,
    executions,
    brief,
    busyAction,
    copyStatus,
    refreshHealth,
    refreshTerminalAccounts,
    refreshExecutions,
    addAccount,
    removeAccount,
    unlock,
    lock,
    placeOrder,
    modifyPosition,
    moveToBreakeven,
    closePosition,
    closeAllPositions,
    cancelOrder,
    cancelAllOrders,
  };
}
