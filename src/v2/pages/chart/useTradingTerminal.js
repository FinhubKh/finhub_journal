import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { getPreSessionBrief } from '../../../api/coach';
import {
  cancelTerminalOrder,
  closeTerminalPosition,
  getTerminalHealth,
  getTerminalSymbolSpec,
  listTradeExecutions,
  lockTerminalSession,
  modifyTerminalPosition,
  placeTerminalOrder,
  resolveTerminalWsUrl,
  unlockTerminalSession,
} from '../../../api/terminal';

/**
 * In-memory live MT5 trading session controller.
 * - Master passwords are sent once to POST /terminal/session/unlock and NEVER stored anywhere.
 * - Session tokens live exclusively in React state / ref memory (never localStorage/sessionStorage).
 * - Leaving the chart or closing the tab releases the isolated MT5 trade slot immediately.
 */
export default function useTradingTerminal({ symbolId }) {
  const [session, setSession] = useState(null); // { token, accountId, accountName, login, server, tradeMode }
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

  const wsRef = useRef(null);
  const sessionRef = useRef(null);
  const symbolRef = useRef(symbolId);
  sessionRef.current = session;
  symbolRef.current = symbolId;

  const refreshHealth = useCallback(async () => {
    const h = await getTerminalHealth();
    setPoolHealth(h);
    return h;
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const refreshExecutions = useCallback(async (accId) => {
    const targetId = accId || sessionRef.current?.accountId;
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
    setBrief(null);
    setBusyAction('');
  }, []);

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

  // Load Finhub Desk Pre-Session Risk Shield & recent execution audit on unlock
  useEffect(() => {
    if (!session?.accountId) return undefined;
    let cancelled = false;
    void refreshExecutions(session.accountId);
    getPreSessionBrief(session.accountId)
      .then((b) => {
        if (!cancelled) setBrief(b);
      })
      .catch(() => {
        if (!cancelled) setBrief(null);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.accountId, refreshExecutions]);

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
          if (msg.account) setAccount(msg.account);
          setPositions(Array.isArray(msg.positions) ? msg.positions : []);
          setOrders(Array.isArray(msg.orders) ? msg.orders : []);
          setQuote(msg.quote || null);
          if (msg.spec) setSpec(msg.spec);
          setWsStatus('live');
        } else if (msg?.type === 'session_expired') {
          toast.info(msg.message || 'MT5 trading session expired. Unlock again to continue trading.');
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

  // Release isolated bridge trade slot cleanly when leaving ChartPage or closing the tab
  useEffect(() => {
    const onPageHide = () => {
      const tok = sessionRef.current?.token;
      if (tok) void lockTerminalSession(tok);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      const tok = sessionRef.current?.token;
      if (tok) void lockTerminalSession(tok);
    };
  }, []);

  const unlock = useCallback(async ({ accountId, masterPassword, login, server, acceptedDisclaimer }) => {
    setBusyAction('unlock');
    try {
      const res = await unlockTerminalSession({
        accountId,
        masterPassword,
        login,
        server,
        acceptedDisclaimer,
      });
      const acc = res.account || null;
      setSession({
        token: res.session_token,
        accountId,
        accountName: res.account_name || acc?.name || `MT5 ${acc?.login || login}`,
        login: acc?.login || login,
        server: acc?.server || server,
        tradeMode: acc?.trade_mode || 'unknown',
      });
      if (acc) setAccount(acc);
      toast.success(`MT5 Terminal unlocked · ${acc?.server || server} (${String(acc?.trade_mode || 'mt5').toUpperCase()})`);
      void refreshHealth();
      return res;
    } finally {
      setBusyAction('');
    }
  }, [refreshHealth]);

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
      return res;
    } catch (err) {
      toast.error(err?.message || 'Order rejected by broker');
      void refreshExecutions();
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [requestWsRefresh, refreshExecutions]);

  const modifyPosition = useCallback(async (ticket, { sl, tp }) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction(`mod-${ticket}`);
    try {
      const res = await modifyTerminalPosition(tok, ticket, { sl, tp });
      toast.success(`Updated SL/TP on #${ticket}`);
      requestWsRefresh();
      void refreshExecutions();
      return res;
    } catch (err) {
      toast.error(err?.message || `Could not update #${ticket}`);
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [requestWsRefresh, refreshExecutions]);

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
      const clientOrderId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `close-${ticket}-${Date.now()}`;
      const res = await closeTerminalPosition(tok, ticket, { volume, clientOrderId });
      toast.success(volume ? `Partially closed ${volume} lots on #${ticket}` : `Closed position #${ticket}`);
      requestWsRefresh();
      void refreshExecutions();
      return res;
    } catch (err) {
      toast.error(err?.message || `Could not close #${ticket}`);
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [requestWsRefresh, refreshExecutions]);

  const cancelOrder = useCallback(async (ticket) => {
    const tok = sessionRef.current?.token;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction(`cancel-${ticket}`);
    try {
      const res = await cancelTerminalOrder(tok, ticket);
      toast.success(`Canceled pending order #${ticket}`);
      requestWsRefresh();
      void refreshExecutions();
      return res;
    } catch (err) {
      toast.error(err?.message || `Could not cancel #${ticket}`);
      throw err;
    } finally {
      setBusyAction('');
    }
  }, [requestWsRefresh, refreshExecutions]);

  return {
    connected: Boolean(session?.token),
    session,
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
    refreshHealth,
    refreshExecutions,
    unlock,
    lock,
    placeOrder,
    modifyPosition,
    moveToBreakeven,
    closePosition,
    cancelOrder,
  };
}
