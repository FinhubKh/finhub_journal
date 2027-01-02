import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { terminalErrorMessage } from '../../../lib/terminalErrors';
import { toast } from 'react-toastify';
import { getPreSessionBrief } from '../../../api/coach';
import {
  cancelTerminalOrder,
  closeTerminalPosition,
  createTerminalAccount,
  deleteTerminalAccount,
  forgetTerminalCredentials,
  getTerminalHealth,
  getTerminalSymbolSpec,
  keepaliveTerminalSessions,
  listTerminalAccounts,
  listTradeExecutions,
  lockTerminalSession,
  modifyTerminalPosition,
  placeTerminalOrder,
  resolveTerminalWsUrl,
  unlockTerminalSession,
} from '../../../api/terminal';
import {
  COPY_STORE_EVENT,
  patchTerminalPoolSession,
  readTerminalSessionPool,
  removeTerminalPoolSession,
  removeTerminalPoolSessionsByToken,
  setActiveTerminalAccountId,
  upsertTerminalPoolSession,
} from '../../../lib/copyTrading/copyStore';
import useCopyTrader from './useCopyTrader';

const KEEPALIVE_INTERVAL_MS = 4 * 60 * 1000; // 4 minutes — keeps all unlocked slots alive while Desk is open
let keepaliveEndpointMissing = false;

/**
 * Live MT5 trading session + multi-account pool controller.
 * - Keeps multiple unlocked MT5 accounts alive simultaneously in localStorage (opaque session_token handles ONLY).
 * - Switching between already-unlocked accounts is 1-click instant (<50ms, zero password, zero MT5 reboot).
 * - Runs a silent 4-minute keep-alive heartbeat across all unlocked accounts (Master + Copiers).
 * - Pre-warms copier broker specs and executes simultaneous fast-mode copy trades.
 */
export default function useTradingTerminal({ symbolId, newsBriefAccountId = '', enabled = true }) {
  const [terminalAccounts, setTerminalAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(Boolean(enabled));
  const [pool, setPool] = useState(() => readTerminalSessionPool());
  const session = enabled && pool.activeAccountId ? (pool.sessions[pool.activeAccountId] || null) : null;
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

  const wsRef = useRef(null);
  const sessionRef = useRef(null);
  const poolRef = useRef(pool);
  const symbolRef = useRef(symbolId);
  const poolHealthRef = useRef(poolHealth);
  const accountRef = useRef(account);
  const specRef = useRef(spec);
  const quoteRef = useRef(quote);
  const positionsRef = useRef(positions);
  sessionRef.current = session;
  poolRef.current = pool;
  symbolRef.current = symbolId;
  poolHealthRef.current = poolHealth;
  accountRef.current = account;
  specRef.current = spec;
  quoteRef.current = quote;
  positionsRef.current = positions;

  const copier = useCopyTrader({ enabled });

  // Stay in sync when another mounted component (CopyTraderPage / TerminalAccountsPage / another tab) updates the session pool
  useEffect(() => {
    function syncPool() {
      setPool(readTerminalSessionPool());
    }
    window.addEventListener(COPY_STORE_EVENT, syncPool);
    window.addEventListener('storage', syncPool);
    return () => {
      window.removeEventListener(COPY_STORE_EVENT, syncPool);
      window.removeEventListener('storage', syncPool);
    };
  }, []);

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
    if (!enabled) {
      setAccountsLoading(false);
      return;
    }
    void refreshHealth();
    void refreshTerminalAccounts();
  }, [enabled, refreshHealth, refreshTerminalAccounts]);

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

  const clearActiveView = useCallback(() => {
    setWsStatus('idle');
    setAccount(null);
    setPositions([]);
    setOrders([]);
    setQuote(null);
    setSpec(null);
    setExecutions([]);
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

  // Load execution audit for the currently active terminal account
  useEffect(() => {
    if (!session?.terminalAccountId) return;
    void refreshExecutions(session.terminalAccountId);
  }, [session?.terminalAccountId, refreshExecutions]);

  // Pre-warm copier broker specs whenever active Master account or chart symbol changes
  useEffect(() => {
    if (!session?.terminalAccountId || !symbolId) return;
    copier.prewarmCopierSpecs(session.terminalAccountId, symbolId);
  }, [session?.terminalAccountId, symbolId, copier.routes, copier.copierSessions, copier.prewarmCopierSpecs]);

  // Silent keep-alive heartbeat for ALL unlocked sessions (Master + Copiers) every 4 minutes
  const unlockedCount = Object.keys(pool.sessions).length;
  useEffect(() => {
    if (!enabled || unlockedCount === 0) return undefined;

    async function pingAll() {
      const entries = Object.values(readTerminalSessionPool().sessions);
      if (entries.length === 0) return;
      const tokens = entries.map((e) => e.token).filter(Boolean);
      if (tokens.length === 0) return;

      if (!keepaliveEndpointMissing) {
        try {
          const res = await keepaliveTerminalSessions(tokens);
          if (Array.isArray(res?.expired) && res.expired.length > 0) {
            const nextPool = removeTerminalPoolSessionsByToken(res.expired);
            setPool(nextPool);
            void refreshHealth();
          }
          return;
        } catch (err) {
          if (err?.status === 404 || err?.status === 405) {
            keepaliveEndpointMissing = true;
          } else {
            return;
          }
        }
      }

      // Graceful fallback against pre-upgrade VPS: touch each slot via lightweight symbol-spec ping
      const sym = symbolRef.current || 'XAUUSD';
      const expired = [];
      await Promise.allSettled(
        entries.map(async (entry) => {
          try {
            await getTerminalSymbolSpec(entry.token, sym);
          } catch (err) {
            if (err?.status === 401) expired.push(entry.token);
          }
        }),
      );
      if (expired.length > 0) {
        const nextPool = removeTerminalPoolSessionsByToken(expired);
        setPool(nextPool);
        void refreshHealth();
      }
    }

    const timer = window.setInterval(() => { void pingAll(); }, KEEPALIVE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, unlockedCount, refreshHealth]);

  // Optional Risk Shield news blackouts
  useEffect(() => {
    if (!session?.token || !newsBriefAccountId) {
      setBrief(null);
      return undefined;
    }
    let cancelled = false;
    getPreSessionBrief(newsBriefAccountId)
      .then((b) => { if (!cancelled) setBrief(b); })
      .catch(() => { if (!cancelled) setBrief(null); });
    return () => { cancelled = true; };
  }, [session?.token, newsBriefAccountId]);

  // Live WebSocket snapshot stream for the active terminal account
  useEffect(() => {
    const token = session?.token;
    const accId = session?.terminalAccountId;
    if (!token || !accId) {
      setWsStatus('idle');
      return undefined;
    }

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
          if (msg.account) {
            setAccount(msg.account);
            patchTerminalPoolSession(accId, {
              balance: Number(msg.account.balance) || 0,
              equity: Number(msg.account.equity) || Number(msg.account.balance) || 0,
              currency: msg.account.currency || 'USD',
              tradeMode: msg.account.trade_mode || 'unknown',
            });
          }
          setPositions(Array.isArray(msg.positions) ? msg.positions : []);
          setOrders(Array.isArray(msg.orders) ? msg.orders : []);
          setQuote(msg.quote?.error ? { ...msg.quote, error: terminalErrorMessage(msg.quote.error) } : msg.quote || null);
          if (msg.spec) setSpec(msg.spec);
          setWsStatus('live');
        } else if (msg?.type === 'session_expired') {
          const wasStaleRestore = restoredOnMountRef.current;
          restoredOnMountRef.current = false;
          if (!wasStaleRestore) {
            toast.info('MT5 trading session expired. Unlock again to continue trading.');
          }
          ws.close();
          const nextPool = removeTerminalPoolSession(accId);
          setPool(nextPool);
          clearActiveView();
          void refreshHealth();
        }
      };

      ws.onclose = (ev) => {
        if (wsRef.current === ws) wsRef.current = null;
        if (cancelled) return;
        if (ev.code === 4401 || ev.code === 1008) {
          const nextPool = removeTerminalPoolSession(accId);
          setPool(nextPool);
          clearActiveView();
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
        try { ws.close(); } catch { /* ignore */ }
      }
    };
  }, [session?.token, session?.terminalAccountId, clearActiveView, refreshHealth]);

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
    return () => { cancelled = true; };
  }, [session?.token, symbolId]);

  const addAccount = useCallback(async ({ label, broker, server, login, accountType }) => {
    const created = await createTerminalAccount({ label, broker, server, login, accountType });
    setTerminalAccounts((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
    toast.success(`Added MT5 Trade Account "${created.label}"`);
    return created;
  }, []);

  const removeAccount = useCallback(async (id) => {
    if (!id) return;
    const existing = readTerminalSessionPool().sessions[id];
    if (existing) {
      const nextPool = removeTerminalPoolSession(id);
      setPool(nextPool);
      if (sessionRef.current?.terminalAccountId === id) clearActiveView();
      if (existing.token) await lockTerminalSession(existing.token);
    }
    await deleteTerminalAccount(id);
    setTerminalAccounts((prev) => prev.filter((a) => a.id !== id));
    toast.info('Removed MT5 Trade Account.');
    void refreshHealth();
  }, [clearActiveView, refreshHealth]);

  /**
   * 1-click INSTANT switch to an already-unlocked account in the session pool.
   * Zero password prompt, zero MT5 reboot, keeps previous account alive!
   */
  const switchAccount = useCallback((terminalAccountId) => {
    const currentPool = readTerminalSessionPool();
    const target = currentPool.sessions[terminalAccountId];
    if (!target?.token) return false;
    if (currentPool.activeAccountId === terminalAccountId) return true;
    const nextPool = setActiveTerminalAccountId(terminalAccountId);
    setPool(nextPool);
    setAccount({
      login: target.login,
      server: target.server,
      name: target.accountName,
      balance: target.balance,
      equity: target.equity,
      currency: target.currency,
      trade_mode: target.tradeMode,
    });
    setPositions([]);
    setOrders([]);
    setSpec(null);
    setQuote(null);
    toast.success(`Switched instantly to ${target.accountName || `MT5 ${target.login}`}`);
    return true;
  }, []);

  /**
   * Unlock a terminal account and make it the active account.
   * Keeps previously unlocked accounts alive in their slots unless the bridge pool is completely full (0 free slots).
   */
  const unlock = useCallback(async ({
    terminalAccountId,
    masterPassword,
    login,
    server,
    acceptedDisclaimer,
    rememberCredentials = false,
    useSavedCredentials = false,
  }) => {
    // Fast path: if already unlocked and not explicitly saving new credentials, switch instantly!
    const existing = readTerminalSessionPool().sessions[terminalAccountId];
    if (existing?.token && !rememberCredentials && !masterPassword) {
      switchAccount(terminalAccountId);
      return { session_token: existing.token, account_name: existing.accountName };
    }

    setBusyAction('unlock');
    const currentPool = readTerminalSessionPool();
    const prevSession = sessionRef.current;
    const isSwitchingAccount = Boolean(prevSession?.token && prevSession.terminalAccountId !== terminalAccountId);
    const slotsFree = poolHealthRef.current?.available_slots;

    try {
      // Only free an old slot if ALL bridge slots are currently full (0 free) so multi-account stays instant!
      if (isSwitchingAccount && !existing && slotsFree === 0 && prevSession?.token) {
        const isPrevCopierTarget = copier.routes.some(
          (r) => r.enabled && r.copierAccountId === prevSession.terminalAccountId,
        );
        if (!isPrevCopierTarget) {
          await lockTerminalSession(prevSession.token);
          const trimmed = removeTerminalPoolSession(prevSession.terminalAccountId);
          setPool(trimmed);
          clearActiveView();
        }
      }

      const res = await unlockTerminalSession({
        terminalAccountId,
        masterPassword,
        login,
        server,
        acceptedDisclaimer,
        rememberCredentials,
        useSavedCredentials,
      });

      const acc = res.account || res.account_info || null;
      restoredOnMountRef.current = false;
      const entry = {
        token: res.session_token,
        terminalAccountId: String(terminalAccountId),
        accountName: res.account_name || acc?.name || `MT5 ${acc?.login || login}`,
        login: acc?.login || login,
        server: acc?.server || server,
        tradeMode: acc?.trade_mode || 'unknown',
        balance: Number(acc?.balance) || 0,
        equity: Number(acc?.equity) || Number(acc?.balance) || 0,
        currency: acc?.currency || 'USD',
        unlockedAt: Date.now(),
      };
      const nextPool = upsertTerminalPoolSession(entry, { makeActive: true });
      setPool(nextPool);
      if (acc) setAccount(acc);
      setPositions([]);
      setOrders([]);

      const keptAlive = Object.keys(currentPool.sessions).filter((id) => id !== terminalAccountId).length;
      toast.success(
        `${isSwitchingAccount ? 'Connected ·' : 'MT5 Terminal unlocked ·'} ${entry.accountName}${keptAlive > 0 ? ` (${keptAlive + 1} live)` : ''}`,
      );
      void refreshHealth();
      void refreshTerminalAccounts();
      return res;
    } finally {
      setBusyAction('');
    }
  }, [clearActiveView, copier.routes, refreshHealth, refreshTerminalAccounts, switchAccount]);

  const lockAccount = useCallback(async (terminalAccountId) => {
    const targetId = terminalAccountId || sessionRef.current?.terminalAccountId;
    if (!targetId) return;
    const entry = readTerminalSessionPool().sessions[targetId];
    const wasActive = sessionRef.current?.terminalAccountId === targetId;
    const nextPool = removeTerminalPoolSession(targetId);
    setPool(nextPool);
    if (wasActive) clearActiveView();
    if (entry?.token) {
      await lockTerminalSession(entry.token);
      toast.info(`Locked ${entry.accountName || 'MT5 session'}`);
      void refreshHealth();
    }
  }, [clearActiveView, refreshHealth]);

  const lock = useCallback(async () => {
    await lockAccount(sessionRef.current?.terminalAccountId);
  }, [lockAccount]);

  const forgetCredentials = useCallback(async (terminalAccountId) => {
    if (!terminalAccountId) return;
    await forgetTerminalCredentials(terminalAccountId);
    setTerminalAccounts((prev) => prev.map((a) => (
      a.id === terminalAccountId ? { ...a, has_saved_credentials: false } : a
    )));
    toast.info('Removed saved encrypted login for this account.');
  }, []);

  const placeOrder = useCallback(async (payload) => {
    const tok = sessionRef.current?.token;
    const masterAccId = sessionRef.current?.terminalAccountId;
    if (!tok) throw new Error('Trading terminal is locked');
    setBusyAction('order');
    try {
      // Fast Mode: fire Master + all active unlocked Copiers simultaneously (<200ms)
      let res = null;
      let handledByFastCopy = false;
      if (copier.fastMode && !copier.globalPaused && masterAccId) {
        res = await copier.executeSimultaneousOrder({
          masterToken: tok,
          masterAccountId: masterAccId,
          masterAccount: accountRef.current,
          masterSpec: specRef.current,
          masterQuote: quoteRef.current,
          masterPayload: payload,
        });
        handledByFastCopy = res != null;
      }

      const deskManagedOpenIds = !handledByFastCopy
        ? copier.getUnlockedCopierIdsForMaster(masterAccId)
        : [];
      const deskSequentialCopy = deskManagedOpenIds.length > 0;
      if (!handledByFastCopy) {
        res = await placeTerminalOrder(
          tok,
          deskSequentialCopy ? { ...payload, desk_managed_copiers: deskManagedOpenIds } : payload,
        );
      }

      const sideLabel = String(payload.side || '').toUpperCase();
      const typeLabel = String(payload.order_type || 'market').toUpperCase();
      toast.success(
        `${sideLabel} ${res.volume || payload.volume} ${res.broker_symbol || payload.symbol} (${typeLabel}) filled${res.filled_price || res.price ? ` @ ${res.filled_price || res.price}` : ''}`,
      );
      requestWsRefresh();
      void refreshExecutions();

      if (deskSequentialCopy) {
        void copier.mirrorOpenOrder({
          masterAccountId: masterAccId,
          masterAccount: accountRef.current,
          masterSpec: specRef.current,
          masterPayload: payload,
          masterResult: res,
        });
      }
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
      const masterAccId = sessionRef.current?.terminalAccountId;
      const masterPos = positionsRef.current.find((p) => String(p.ticket) === String(ticket)) || null;
      const deskManagedCopiers = copier.getUnlockedCopierIdsForTicket(ticket, masterAccId);
      const res = await modifyTerminalPosition(tok, ticket, { sl, tp, deskManagedCopiers });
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
      const masterAccId = sessionRef.current?.terminalAccountId;
      const masterPos = positionsRef.current.find((p) => String(p.ticket) === String(ticket)) || null;
      const clientOrderId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `close-${ticket}-${Date.now()}`;
      const deskManagedCopiers = copier.getUnlockedCopierIdsForTicket(ticket, masterAccId);
      const res = await closeTerminalPosition(tok, ticket, { volume, clientOrderId, deskManagedCopiers });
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
      const deskManagedCopiers = copier.getUnlockedCopierIdsForTicket(ticket, sessionRef.current?.terminalAccountId);
      const res = await cancelTerminalOrder(tok, ticket, { deskManagedCopiers });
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
          const deskManagedCopiers = copier.getUnlockedCopierIdsForTicket(pos.ticket, sessionRef.current?.terminalAccountId);
          await closeTerminalPosition(tok, pos.ticket, { clientOrderId, deskManagedCopiers });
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
          const deskManagedCopiers = copier.getUnlockedCopierIdsForTicket(ord.ticket, sessionRef.current?.terminalAccountId);
          await cancelTerminalOrder(tok, ord.ticket, { deskManagedCopiers });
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
        fastMode: copier.fastMode,
        activeNames: [],
        setPaused: copier.setGlobalPaused,
      };
    }
    const accMap = new Map(terminalAccounts.map((a) => [a.id, a]));
    const matching = copier.routes.filter((r) => r.enabled && r.masterAccountId === masterId);
    const activeNames = [];
    let lockedCount = 0;
    for (const r of matching) {
      const cSess = pool.sessions[r.copierAccountId];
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
      fastMode: copier.fastMode,
      activeNames,
      setPaused: copier.setGlobalPaused,
    };
  }, [session?.terminalAccountId, terminalAccounts, copier.routes, pool.sessions, copier.globalPaused, copier.fastMode, copier.setGlobalPaused]);

  return {
    connected: Boolean(session?.token),
    session,
    unlockedSessions: pool.sessions,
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
    switchAccount,
    unlock,
    lock,
    lockAccount,
    forgetCredentials,
    placeOrder,
    modifyPosition,
    moveToBreakeven,
    closePosition,
    closeAllPositions,
    cancelOrder,
    cancelAllOrders,
  };
}
