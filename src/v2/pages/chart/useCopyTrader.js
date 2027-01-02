import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  deleteCopyRouteInDb,
  insertCopyLinksInDb,
  listCopyRoutesFromDb,
  listOpenCopyLinksFromDb,
  markCopyLinksStatusInDb,
  setCopyRoutesEnabledInDb,
  updateCopyLinkVolumesInDb,
  upsertCopyRouteInDb,
} from '../../../api/copyTrading';
import {
  cancelTerminalOrder,
  closeTerminalPosition,
  getCopyMirrorStatus,
  getTerminalSymbolSpec,
  lockTerminalSession,
  modifyTerminalPosition,
  placeTerminalCopyOrders,
  placeTerminalOrder,
  syncCopyMirror,
  unlockTerminalSession,
} from '../../../api/terminal';
import {
  DEFAULT_COPY_RULE,
  buildCopierOrderPayload,
  checkSlippageGuard,
  computeCopyVolume,
  computeCopierCloseVolume,
  detectCircularRoute,
  summarizeCopyBatch,
} from '../../../lib/copyTrading/copier';
import {
  COPY_STORE_EVENT,
  appendCopyActivity,
  clearCopyActivity,
  readCopyActivity,
  readCopyFastMode,
  readCopyLinks,
  readCopyPaused,
  readCopyPausedRouteIds,
  readCopyRoutes,
  readTerminalSessionPool,
  removeTerminalPoolSession,
  upsertTerminalPoolSession,
  writeCopyFastMode,
  writeCopyLinks,
  writeCopyPaused,
  writeCopyPausedRouteIds,
  writeCopyRoutes,
} from '../../../lib/copyTrading/copyStore';
import { createPauseController } from '../../../lib/copyTrading/copyPause';

const SPEC_CACHE_TTL_MS = 90_000;
// Module-level shared spec cache + bridge copy endpoint probe so all mounted hooks share pre-warmed specs
const sharedSpecCache = new Map(); // `${token}:${symbol}` -> { spec, fetchedAt }
let bridgeCopyEndpointUnavailable = false;
let cloudHydratedOnce = false;
let pauseInFlight = false;

const pauseController = createPauseController({
  listRoutes: listCopyRoutesFromDb,
  setEnabled: setCopyRoutesEnabledInDb,
  sync: syncCopyMirror,
  store: {
    readPaused: readCopyPaused,
    writePaused: writeCopyPaused,
    readIds: readCopyPausedRouteIds,
    writeIds: writeCopyPausedRouteIds,
    readRoutes: readCopyRoutes,
    writeRoutes: writeCopyRoutes,
  },
});

function reportPauseFailure(res) {
  toast.error(res.routesDisabled
    ? `Routes were turned off, but the copy server did not confirm the pause (${res.error}). Try Pause All again.`
    : `Could not pause copy trading: ${res.error}`);
}

/** While paused, keep the route off in the DB and remember whether resume should enable it. */
function routeForDb(route) {
  const ids = readCopyPausedRouteIds();
  if (!ids) return route;
  const id = String(route.id);
  const rest = ids.filter((x) => x !== id);
  if (!readCopyPaused()) {
    // An unconfirmed pause attempt: an explicit edit now decides this route's state.
    writeCopyPausedRouteIds(rest.length ? rest : null);
    return route;
  }
  writeCopyPausedRouteIds(route.enabled ? [...rest, id] : rest);
  return { ...route, enabled: false };
}

function makeId(prefix = 'cr') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isSessionExpiredError(err) {
  const status = Number(err?.status);
  const msg = String(err?.message || '').toLowerCase();
  return status === 401 || msg.includes('session expired') || msg.includes('session worker disconnected');
}

function showBatchToast(summary) {
  if (!summary) return;
  if (summary.tone === 'error') toast.error(summary.message);
  else if (summary.tone === 'warning') toast.warning(summary.message);
  else toast.success(summary.message);
}

function getCachedSpec(token, symbol) {
  if (!token || !symbol) return null;
  const hit = sharedSpecCache.get(`${token}:${String(symbol).toUpperCase()}`);
  if (!hit) return null;
  if (Date.now() - hit.fetchedAt > SPEC_CACHE_TTL_MS) {
    sharedSpecCache.delete(`${token}:${String(symbol).toUpperCase()}`);
    return null;
  }
  return hit.spec;
}

function setCachedSpec(token, symbol, spec) {
  if (!token || !symbol || !spec) return;
  sharedSpecCache.set(`${token}:${String(symbol).toUpperCase()}`, { spec, fetchedAt: Date.now() });
}

/**
 * Multi-Account Desk Copy Trader controller.
 * - Uses the unified localStorage multi-session pool (unlock once -> switch or copy immediately).
 * - Syncs copy routes & open ticket links with Supabase `copy_routes` / `copy_links`.
 * - Pre-warms copier symbol specs and executes simultaneous fire-together entries (~150-250ms).
 */
export default function useCopyTrader({ enabled = true } = {}) {
  const [routes, setRoutes] = useState(() => readCopyRoutes());
  const [globalPaused, setGlobalPausedState] = useState(() => readCopyPaused());
  const [fastMode, setFastModeState] = useState(() => readCopyFastMode());
  const [copierSessions, setCopierSessions] = useState(() => readTerminalSessionPool().sessions);
  const [links, setLinks] = useState(() => readCopyLinks());
  const [activity, setActivity] = useState(() => readCopyActivity());
  const [cloudSynced, setCloudSynced] = useState(cloudHydratedOnce);
  const [busyCopierId, setBusyCopierId] = useState('');
  const [mirrorStatus, setMirrorStatus] = useState(null);
  const [pauseBusy, setPauseBusy] = useState(false);

  const routesRef = useRef(routes);
  const pausedRef = useRef(globalPaused);
  const fastModeRef = useRef(fastMode);
  const mirrorStatusRef = useRef(mirrorStatus);
  const lastDaemonEventTsRef = useRef(0);
  routesRef.current = routes;
  pausedRef.current = globalPaused;
  fastModeRef.current = fastMode;
  mirrorStatusRef.current = mirrorStatus;

  // Keep multiple mounted consumers (ChartPage + CopyTraderPage + TerminalAccountsPage) in sync
  useEffect(() => {
    function syncFromStore() {
      setRoutes(readCopyRoutes());
      setGlobalPausedState(readCopyPaused());
      setFastModeState(readCopyFastMode());
      setCopierSessions(readTerminalSessionPool().sessions);
      setLinks(readCopyLinks());
      setActivity(readCopyActivity());
    }
    window.addEventListener(COPY_STORE_EVENT, syncFromStore);
    window.addEventListener('storage', syncFromStore);
    return () => {
      window.removeEventListener(COPY_STORE_EVENT, syncFromStore);
      window.removeEventListener('storage', syncFromStore);
    };
  }, []);

  // Hydrate copy_routes & open copy_links from Supabase once per tab session
  useEffect(() => {
    if (!enabled || cloudHydratedOnce) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [dbRoutes, dbLinks] = await Promise.all([
          listCopyRoutesFromDb(),
          listOpenCopyLinksFromDb(),
        ]);
        if (cancelled) return;
        if (Array.isArray(dbRoutes)) {
          cloudHydratedOnce = true;
          setCloudSynced(true);
          const localRoutes = readCopyRoutes();
          if (dbRoutes.length > 0) {
            const res = await pauseController.reconcile(dbRoutes);
            if (!res.ok) reportPauseFailure(res);
            else if (res.legacyServer) toast.warning('The copy server is on an older version and may take a few seconds to pause.');
            setRoutes(readCopyRoutes());
            setGlobalPausedState(readCopyPaused());
          } else if (localRoutes.length > 0) {
            // Migrate any locally created routes up to Supabase cleanly
            const saved = await Promise.all(localRoutes.map((r) => upsertCopyRouteInDb(routeForDb(r))));
            const synced = saved.filter(Boolean);
            if (!cancelled && synced.length > 0) {
              const res = await pauseController.reconcile(synced);
              if (!res.ok) reportPauseFailure(res);
              setRoutes(readCopyRoutes());
            }
          }
        }
        if (dbLinks && typeof dbLinks === 'object' && Object.keys(dbLinks).length > 0) {
          const merged = { ...readCopyLinks(), ...dbLinks };
          setLinks(merged);
          writeCopyLinks(merged);
        }
      } catch {
        /* local fallback stays active */
      }
    })();
    return () => { cancelled = true; };
  }, [enabled]);

  const setGlobalPaused = useCallback(async (paused) => {
    if (pauseInFlight) return false;
    const next = Boolean(paused);
    pauseInFlight = true;
    setPauseBusy(true);
    try {
      const res = next ? await pauseController.pause() : await pauseController.resume();
      pausedRef.current = readCopyPaused();
      setGlobalPausedState(pausedRef.current);
      setRoutes(readCopyRoutes());
      if (!res.ok) {
        if (next) reportPauseFailure(res);
        else toast.error(`Could not resume copy trading: ${res.error}`);
        return false;
      }
      if (res.legacyServer) {
        toast.warning('Copy routes paused. The copy server is on an older version, so open copied trades may need to be closed manually.');
      } else {
        toast.info(next
          ? 'Copy trading paused. New trades will not mirror; open copied trades still close with the Master.'
          : 'Copy trading resumed.');
      }
      return true;
    } finally {
      pauseInFlight = false;
      setPauseBusy(false);
    }
  }, []);

  const setFastMode = useCallback((enabled) => {
    const next = Boolean(enabled);
    setFastModeState(next);
    writeCopyFastMode(next);
    toast.info(
      next
        ? 'Fast Parallel Mode enabled — Master & Copiers fire together.'
        : 'Sequential Guard Mode enabled — Copiers verify Master fill price first.',
    );
  }, []);

  const refreshCloudLinks = useCallback(async () => {
    try {
      const dbLinks = await listOpenCopyLinksFromDb();
      if (dbLinks && typeof dbLinks === 'object') {
        setLinks(dbLinks);
        writeCopyLinks(dbLinks);
      }
    } catch {
      /* ignore transient fetch failures */
    }
  }, []);

  const refreshMirrorStatus = useCallback(async () => {
    try {
      const res = await getCopyMirrorStatus();
      if (res && typeof res === 'object') {
        setMirrorStatus(res);
        const latestTs = Number(res.recent_events?.[0]?.ts) || 0;
        if (latestTs > lastDaemonEventTsRef.current) {
          lastDaemonEventTsRef.current = latestTs;
          void refreshCloudLinks();
        }
      }
      return res;
    } catch {
      return null;
    }
  }, [refreshCloudLinks]);

  const nudgeMirrorSync = useCallback(async () => {
    try {
      await syncCopyMirror();
      setTimeout(() => {
        void refreshMirrorStatus();
      }, 1200);
    } catch {
      /* bridge may be offline or older version */
    }
  }, [refreshMirrorStatus]);

  const saveRoute = useCallback((input) => {
    const current = readCopyRoutes();
    const editingId = input?.id || null;
    const check = detectCircularRoute(current, input.masterAccountId, input.copierAccountId, editingId);
    if (!check.valid) throw new Error(check.reason);

    const normalized = {
      id: editingId || makeId('route'),
      masterAccountId: String(input.masterAccountId),
      copierAccountId: String(input.copierAccountId),
      enabled: input.enabled !== false,
      lotMode: ['multiplier', 'fixed', 'equity_ratio'].includes(input.lotMode) ? input.lotMode : DEFAULT_COPY_RULE.lotMode,
      multiplier: Math.max(0.01, Number(input.multiplier) || DEFAULT_COPY_RULE.multiplier),
      fixedLot: Math.max(0.01, Number(input.fixedLot) || DEFAULT_COPY_RULE.fixedLot),
      maxLot: Math.max(0, Number(input.maxLot) || 0),
      copySlTp: input.copySlTp !== false,
      invertSide: Boolean(input.invertSide),
      maxSlippagePips: Math.max(0, Number(input.maxSlippagePips) || 0),
      skipBelowMin: Boolean(input.skipBelowMin),
      createdAt: input.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    const next = editingId
      ? current.map((r) => (r.id === editingId ? normalized : r))
      : [normalized, ...current];
    setRoutes(next);
    writeCopyRoutes(next);
    toast.success(editingId ? 'Updated copy route.' : 'Added copy route.');

    // Sync to Supabase asynchronously (updates local ID with DB UUID on creation) & nudge 24/7 daemon
    void upsertCopyRouteInDb(routeForDb(normalized)).then((saved) => {
      if (saved) {
        setCloudSynced(true);
        let merged = saved;
        const pausedIds = readCopyPausedRouteIds();
        if (readCopyPaused() && pausedIds && normalized.enabled) {
          writeCopyPausedRouteIds([...pausedIds.filter((x) => x !== normalized.id && x !== saved.id), saved.id]);
          merged = { ...saved, enabled: true };
        }
        const latest = readCopyRoutes();
        const updated = latest.map((r) => (r.id === normalized.id ? merged : r));
        setRoutes(updated);
        writeCopyRoutes(updated);
      }
      void nudgeMirrorSync();
    });

    return normalized;
  }, [nudgeMirrorSync]);

  const toggleRoute = useCallback((routeId) => {
    const current = readCopyRoutes();
    let toggled = null;
    const next = current.map((r) => {
      if (r.id !== routeId) return r;
      toggled = { ...r, enabled: !r.enabled, updatedAt: Date.now() };
      return toggled;
    });
    setRoutes(next);
    writeCopyRoutes(next);
    if (toggled) {
      void upsertCopyRouteInDb(routeForDb(toggled)).then(() => nudgeMirrorSync());
    }
  }, [nudgeMirrorSync]);

  const deleteRoute = useCallback((routeId) => {
    const current = readCopyRoutes();
    const next = current.filter((r) => r.id !== routeId);
    setRoutes(next);
    writeCopyRoutes(next);
    toast.info('Removed copy route.');
    void deleteCopyRouteInDb(routeId).then(() => nudgeMirrorSync());
  }, [nudgeMirrorSync]);

  const dropCopierSession = useCallback((terminalAccountId) => {
    const pool = removeTerminalPoolSession(terminalAccountId);
    setCopierSessions(pool.sessions);
  }, []);

  const unlockCopier = useCallback(async ({
    terminalAccountId,
    masterPassword,
    login,
    server,
    acceptedDisclaimer,
    rememberCredentials = false,
    useSavedCredentials = false,
  }) => {
    setBusyCopierId(terminalAccountId);
    try {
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
      const pool = upsertTerminalPoolSession(entry, { makeActive: false });
      setCopierSessions(pool.sessions);
      toast.success(`Copier unlocked · ${entry.accountName}`);
      void nudgeMirrorSync();
      return entry;
    } finally {
      setBusyCopierId('');
    }
  }, [nudgeMirrorSync]);

  const lockCopier = useCallback(async (terminalAccountId) => {
    const entry = readTerminalSessionPool().sessions[terminalAccountId];
    if (!entry) return;
    setBusyCopierId(terminalAccountId);
    try {
      const pool = removeTerminalPoolSession(terminalAccountId);
      setCopierSessions(pool.sessions);
      if (entry.token) await lockTerminalSession(entry.token);
      toast.info(`Locked session · ${entry.accountName}`);
    } finally {
      setBusyCopierId('');
    }
  }, []);

  const lockAllCopiers = useCallback(async (excludeAccountId = '') => {
    const pool = readTerminalSessionPool();
    const entries = Object.values(pool.sessions).filter((e) => e.terminalAccountId !== excludeAccountId);
    if (!entries.length) return;
    for (const e of entries) {
      removeTerminalPoolSession(e.terminalAccountId);
    }
    setCopierSessions(readTerminalSessionPool().sessions);
    await Promise.allSettled(entries.map((e) => (e.token ? lockTerminalSession(e.token) : Promise.resolve())));
    toast.info(`Locked ${entries.length} copier session${entries.length === 1 ? '' : 's'}.`);
  }, []);

  const clearActivity = useCallback(() => {
    clearCopyActivity();
    setActivity([]);
  }, []);

  const removeLink = useCallback((masterTicket, copierTicket) => {
    const key = String(masterTicket);
    const cur = { ...readCopyLinks() };
    const existing = cur[key] || [];
    const remaining = existing.filter((l) => String(l.copierTicket) !== String(copierTicket));
    if (remaining.length > 0) cur[key] = remaining;
    else delete cur[key];
    setLinks(cur);
    writeCopyLinks(cur);
    void markCopyLinksStatusInDb(masterTicket, [copierTicket], 'closed');
  }, []);

  /**
   * Background pre-warm of copier broker specs for the active chart symbol
   * so clicking Buy/Sell skips the extra GET /symbol-spec round-trip (~200ms faster).
   */
  const prewarmCopierSpecs = useCallback((masterAccountId, symbolId) => {
    if (!masterAccountId || !symbolId || pausedRef.current) return;
    const pool = readTerminalSessionPool().sessions;
    const targets = routesRef.current.filter(
      (r) => r.enabled && r.masterAccountId === String(masterAccountId),
    );
    for (const route of targets) {
      const cSess = pool[route.copierAccountId];
      if (!cSess?.token) continue;
      if (getCachedSpec(cSess.token, symbolId)) continue;
      void getTerminalSymbolSpec(cSess.token, symbolId)
        .then((spec) => setCachedSpec(cSess.token, symbolId, spec))
        .catch(() => null);
    }
  }, []);

  /**
   * Record newly created links locally + to Supabase `copy_links` asynchronously.
   */
  const persistNewLinks = useCallback((masterTicket, newLinks) => {
    if (!masterTicket || !newLinks.length) return;
    const nextLinks = { ...readCopyLinks() };
    const key = String(masterTicket);
    nextLinks[key] = [...(nextLinks[key] || []), ...newLinks];
    setLinks(nextLinks);
    writeCopyLinks(nextLinks);
    void insertCopyLinksInDb(masterTicket, newLinks);
  }, []);

  const isDaemonCopierConnected = useCallback((copierAccountId) => {
    const st = mirrorStatusRef.current;
    if (!st?.daemon_running || !copierAccountId) return false;
    return Array.isArray(st.copiers) && st.copiers.some(
      (c) => String(c.account_id) === String(copierAccountId) && Boolean(c.connected),
    );
  }, []);

  /**
   * FAST SIMULTANEOUS ENTRY: fires Master + all active unlocked Copiers together.
   * Uses single-hop POST /terminal/copy/orders when supported by bridge, or automatic
   * parallel Promise.allSettled fallback on older bridge deployments (zero breaking errors).
   */
  const executeSimultaneousOrder = useCallback(async ({
    masterToken,
    masterAccountId,
    masterAccount = null,
    masterSpec = null,
    masterQuote = null,
    masterPayload,
  }) => {
    const activeRoutes = !pausedRef.current && fastModeRef.current && masterAccountId
      ? routesRef.current.filter((r) => r.enabled && r.masterAccountId === String(masterAccountId))
      : [];

    if (activeRoutes.length === 0) return null; // Caller should execute normal Master-only path

    const pool = readTerminalSessionPool().sessions;
    const masterRefPrice = Number(masterPayload.price)
      || (masterPayload.side === 'buy' ? Number(masterQuote?.ask) : Number(masterQuote?.bid))
      || 0;
    const masterVolume = Number(masterPayload.volume) || 0;

    // Prepare every copier leg synchronously (<1ms) using pre-warmed specs
    const readyLegs = [];
    const preSkipped = [];
    let daemonDelegatedCount = 0;

    for (const route of activeRoutes) {
      const cSess = pool[route.copierAccountId];
      const copierLabel = cSess?.accountName || `Account ${route.copierAccountId.slice(0, 6)}`;
      const copierSide = route.invertSide ? (masterPayload.side === 'buy' ? 'sell' : 'buy') : masterPayload.side;
      const baseEvent = {
        id: makeId('act'),
        timestamp: Date.now(),
        action: 'open',
        routeId: route.id,
        copierAccountId: route.copierAccountId,
        copierAccountName: copierLabel,
        symbol: masterPayload.symbol,
        side: copierSide,
      };

      if (!cSess?.token) {
        if (isDaemonCopierConnected(route.copierAccountId)) {
          daemonDelegatedCount += 1;
          continue;
        }
        preSkipped.push({
          ...baseEvent,
          volume: 0,
          status: 'skipped',
          detail: 'Copier session locked — unlock or save login in Copy Trader',
        });
        continue;
      }

      const cachedSpec = getCachedSpec(cSess.token, masterPayload.symbol);
      const volCalc = computeCopyVolume({
        masterVolume,
        rule: route,
        masterAccount,
        copierAccount: cSess,
        masterSpec,
        copierSpec: cachedSpec || masterSpec,
      });

      if (volCalc.skipped || volCalc.volume <= 0) {
        preSkipped.push({
          ...baseEvent,
          volume: 0,
          status: 'skipped',
          detail: volCalc.reason || 'Computed lot below minimum',
        });
        continue;
      }

      const copierPayload = buildCopierOrderPayload({
        masterPayload,
        masterResult: masterRefPrice > 0 ? { price: masterRefPrice } : null,
        route,
        copierVolume: volCalc.volume,
        copierSpec: cachedSpec || masterSpec,
      });

      readyLegs.push({
        route,
        cSess,
        copierLabel,
        copierPayload,
        baseEvent,
      });
    }

    if (readyLegs.length === 0) {
      // No browser-unlocked copiers ready: execute Master directly (24/7 VPS daemon mirrors any daemon-connected copiers)
      const masterRes = await placeTerminalOrder(masterToken, masterPayload);
      const mTicket = masterRes?.mt5_ticket ?? null;
      const events = preSkipped.map((e) => ({ ...e, masterTicket: mTicket }));
      if (events.length > 0) {
        setActivity(appendCopyActivity(events));
        showBatchToast(summarizeCopyBatch('Copied to', events));
      }
      if (daemonDelegatedCount > 0) {
        setTimeout(() => { void refreshCloudLinks(); }, 1200);
      }
      return masterRes;
    }

    let masterRes = null;
    let copierOutcomes = [];

    // Try ultra-fast single-hop bridge fan-out first (1 HTTP round-trip total!)
    let usedSingleHop = false;
    if (!bridgeCopyEndpointUnavailable) {
      try {
        const fan = await placeTerminalCopyOrders({
          masterSessionToken: masterToken,
          masterOrder: masterPayload,
          copiers: readyLegs.map((leg) => ({
            route_id: leg.route.id,
            session_token: leg.cSess.token,
            order: leg.copierPayload,
          })),
        });
        usedSingleHop = true;
        masterRes = fan.master;
        if (!masterRes?.ok) {
          const err = new Error(masterRes?.error || 'Order rejected by broker');
          err.status = masterRes?.http_status || 422;
          throw err;
        }
        const byRouteId = new Map((fan.copiers || []).map((c) => [c.route_id, c]));
        copierOutcomes = readyLegs.map((leg) => {
          const r = byRouteId.get(leg.route.id);
          if (r?.ok) return { leg, ok: true, res: r };
          return { leg, ok: false, err: { message: r?.error || 'Broker rejected copier order', status: r?.http_status } };
        });
      } catch (err) {
        if (err?.status === 404 || err?.status === 405) {
          bridgeCopyEndpointUnavailable = true;
        } else if (usedSingleHop || err?.code === 'copy_hold_failed') {
          throw err; // Master genuinely rejected
        }
      }
    }

    // Automatic browser simultaneous fallback when running against pre-upgrade VPS
    if (!usedSingleHop) {
      const settled = await Promise.allSettled([
        placeTerminalOrder(masterToken, {
          ...masterPayload,
          desk_managed_copiers: readyLegs.map((leg) => String(leg.route.copierAccountId)),
        }),
        ...readyLegs.map((leg) => placeTerminalOrder(leg.cSess.token, leg.copierPayload)),
      ]);
      const masterSettled = settled[0];
      if (masterSettled.status === 'rejected') {
        throw masterSettled.reason;
      }
      masterRes = masterSettled.value;
      copierOutcomes = readyLegs.map((leg, i) => {
        const s = settled[i + 1];
        if (s.status === 'fulfilled') return { leg, ok: true, res: s.value };
        return { leg, ok: false, err: s.reason };
      });
    }

    const masterTicket = masterRes?.mt5_ticket ?? null;
    const actualMasterVol = Number(masterRes?.volume) || masterVolume;
    const newLinks = [];
    const activityRows = [...preSkipped.map((e) => ({ ...e, masterTicket }))];

    for (const out of copierOutcomes) {
      const { leg } = out;
      if (out.ok) {
        const res = out.res;
        const cVol = Number(res?.volume) || leg.copierPayload.volume;
        activityRows.push({
          ...leg.baseEvent,
          masterTicket,
          volume: cVol,
          copierTicket: res?.mt5_ticket ?? null,
          filledPrice: res?.filled_price ?? res?.price ?? null,
          status: 'copied',
          detail: res?.mt5_ticket ? `#${res.mt5_ticket}${res.filled_price ? ` @ ${res.filled_price}` : ''}` : 'Filled',
        });
        if (masterTicket && res?.mt5_ticket) {
          newLinks.push({
            routeId: leg.route.id,
            masterAccountId: String(masterAccountId),
            copierAccountId: leg.route.copierAccountId,
            copierAccountName: leg.copierLabel,
            copierTicket: res.mt5_ticket,
            copierVolume: cVol,
            masterVolume: actualMasterVol,
            symbol: masterPayload.symbol,
            side: leg.copierPayload.side,
            orderType: leg.copierPayload.order_type,
            invertSide: Boolean(leg.route.invertSide),
            copySlTp: leg.route.copySlTp !== false,
            createdAt: Date.now(),
          });
        }
      } else {
        if (isSessionExpiredError(out.err)) dropCopierSession(leg.route.copierAccountId);
        activityRows.push({
          ...leg.baseEvent,
          masterTicket,
          volume: 0,
          status: 'failed',
          detail: out.err?.message || 'Broker rejected copier order',
        });
      }
    }

    persistNewLinks(masterTicket, newLinks);
    if (activityRows.length > 0) {
      setActivity(appendCopyActivity(activityRows));
      showBatchToast(summarizeCopyBatch('Copied to', activityRows));
    }
    if (daemonDelegatedCount > 0) {
      setTimeout(() => { void refreshCloudLinks(); }, 1200);
    }
    return masterRes;
  }, [dropCopierSession, isDaemonCopierConnected, persistNewLinks, refreshCloudLinks]);

  /**
   * SEQUENTIAL GUARD MODE: fan out after Master fills (checks exact fill price vs slippage guard).
   */
  const mirrorOpenOrder = useCallback(async ({
    masterAccountId,
    masterAccount = null,
    masterSpec = null,
    masterPayload,
    masterResult,
  }) => {
    if (!masterAccountId || pausedRef.current) return null;
    const activeRoutes = routesRef.current.filter(
      (r) => r.enabled && r.masterAccountId === String(masterAccountId),
    );
    if (activeRoutes.length === 0) return null;

    const pool = readTerminalSessionPool().sessions;
    const masterTicket = masterResult?.mt5_ticket ?? null;
    const masterFillPrice = Number(masterResult?.filled_price) || Number(masterResult?.price) || Number(masterPayload?.price) || 0;
    const masterVolume = Number(masterResult?.volume) || Number(masterPayload?.volume) || 0;

    const results = await Promise.all(
      activeRoutes.map(async (route) => {
        const cSess = pool[route.copierAccountId];
        const copierLabel = cSess?.accountName || `Account ${route.copierAccountId.slice(0, 6)}`;
        const baseEvent = {
          id: makeId('act'),
          timestamp: Date.now(),
          action: 'open',
          routeId: route.id,
          masterTicket,
          copierAccountId: route.copierAccountId,
          copierAccountName: copierLabel,
          symbol: masterPayload.symbol,
          side: route.invertSide ? (masterPayload.side === 'buy' ? 'sell' : 'buy') : masterPayload.side,
        };

        if (!cSess?.token) {
          if (isDaemonCopierConnected(route.copierAccountId)) return null;
          return {
            ...baseEvent,
            volume: 0,
            status: 'skipped',
            detail: 'Copier session locked — unlock or save login in Copy Trader',
          };
        }

        try {
          // Use pre-warmed spec when slippage guard is off; fetch live quote when strict slippage guard is active
          const needsFreshQuote = route.maxSlippagePips > 0 && (masterPayload.order_type || 'market') === 'market';
          const cached = getCachedSpec(cSess.token, masterPayload.symbol);
          const copierSpec = needsFreshQuote || !cached
            ? await getTerminalSymbolSpec(cSess.token, masterPayload.symbol)
            : cached;
          setCachedSpec(cSess.token, masterPayload.symbol, copierSpec);

          const guard = checkSlippageGuard({
            side: baseEvent.side,
            orderType: masterPayload.order_type || 'market',
            masterPrice: masterFillPrice,
            copierQuote: copierSpec,
            maxSlippagePips: route.maxSlippagePips,
            spec: copierSpec,
          });
          if (guard.blocked) {
            return { ...baseEvent, volume: 0, status: 'skipped', detail: guard.reason };
          }

          const volCalc = computeCopyVolume({
            masterVolume,
            rule: route,
            masterAccount,
            copierAccount: cSess,
            masterSpec,
            copierSpec,
          });
          if (volCalc.skipped || volCalc.volume <= 0) {
            return { ...baseEvent, volume: 0, status: 'skipped', detail: volCalc.reason || 'Computed lot below minimum' };
          }

          const copierPayload = buildCopierOrderPayload({
            masterPayload,
            masterResult,
            route,
            copierVolume: volCalc.volume,
            copierSpec,
          });

          const res = await placeTerminalOrder(cSess.token, copierPayload);
          return {
            ...baseEvent,
            volume: Number(res?.volume) || volCalc.volume,
            copierTicket: res?.mt5_ticket ?? null,
            filledPrice: res?.filled_price ?? res?.price ?? null,
            status: 'copied',
            detail: res?.mt5_ticket ? `#${res.mt5_ticket}${res.filled_price ? ` @ ${res.filled_price}` : ''}` : 'Filled',
            link: masterTicket && res?.mt5_ticket
              ? {
                routeId: route.id,
                masterAccountId: String(masterAccountId),
                copierAccountId: route.copierAccountId,
                copierAccountName: copierLabel,
                copierTicket: res.mt5_ticket,
                copierVolume: Number(res.volume) || volCalc.volume,
                masterVolume,
                symbol: masterPayload.symbol,
                side: copierPayload.side,
                orderType: copierPayload.order_type,
                invertSide: Boolean(route.invertSide),
                copySlTp: route.copySlTp !== false,
                createdAt: Date.now(),
              }
              : null,
          };
        } catch (err) {
          if (isSessionExpiredError(err)) dropCopierSession(route.copierAccountId);
          return { ...baseEvent, volume: 0, status: 'failed', detail: err?.message || 'Broker rejected copier order' };
        }
      }),
    );

    const validResults = results.filter(Boolean);
    persistNewLinks(masterTicket, validResults.map((r) => r.link).filter(Boolean));
    const cleanEntries = validResults.map(({ link: _ignored, ...rest }) => rest);
    if (cleanEntries.length > 0) {
      setActivity(appendCopyActivity(cleanEntries));
    }

    const summary = summarizeCopyBatch('Copied to', validResults);
    showBatchToast(summary);
    return { results: validResults, summary };
  }, [dropCopierSession, isDaemonCopierConnected, persistNewLinks]);

  /** Fan out SL/TP modifications on a Master position to all linked open Copier tickets. */
  const mirrorModifyPosition = useCallback(async ({
    masterAccountId,
    masterTicket,
    masterPos = null,
    sl,
    tp,
  }) => {
    if (!masterTicket) return null;
    const legs = (readCopyLinks()[String(masterTicket)] || []).filter(
      (l) => !masterAccountId || l.masterAccountId === String(masterAccountId),
    );
    if (legs.length === 0) return null;

    const pool = readTerminalSessionPool().sessions;
    const results = await Promise.all(
      legs.map(async (leg) => {
        const baseEvent = {
          id: makeId('act'),
          timestamp: Date.now(),
          action: 'modify',
          routeId: leg.routeId,
          masterTicket,
          copierAccountId: leg.copierAccountId,
          copierAccountName: leg.copierAccountName,
          symbol: leg.symbol,
          side: leg.side,
          volume: leg.copierVolume,
        };
        if (leg.copySlTp === false) {
          return { ...baseEvent, status: 'skipped', detail: 'SL/TP sync disabled on route' };
        }
        const cSess = pool[leg.copierAccountId];
        if (!cSess?.token) {
          if (isDaemonCopierConnected(leg.copierAccountId)) return null;
          return { ...baseEvent, status: 'skipped', detail: 'Copier session locked' };
        }

        let targetSl = sl;
        let targetTp = tp;
        if (leg.invertSide && masterPos?.price_open) {
          const entry = Number(masterPos.price_open);
          const slDist = sl > 0 ? Math.abs(entry - sl) : 0;
          const tpDist = tp > 0 ? Math.abs(tp - entry) : 0;
          if (leg.side === 'buy') {
            targetSl = slDist > 0 ? Number((entry - slDist).toFixed(5)) : 0;
            targetTp = tpDist > 0 ? Number((entry + tpDist).toFixed(5)) : 0;
          } else {
            targetSl = slDist > 0 ? Number((entry + slDist).toFixed(5)) : 0;
            targetTp = tpDist > 0 ? Number((entry - tpDist).toFixed(5)) : 0;
          }
        }

        try {
          await modifyTerminalPosition(cSess.token, leg.copierTicket, { sl: targetSl, tp: targetTp });
          return { ...baseEvent, status: 'copied', detail: `Synced SL/TP on #${leg.copierTicket}` };
        } catch (err) {
          if (isSessionExpiredError(err)) dropCopierSession(leg.copierAccountId);
          return { ...baseEvent, status: 'failed', detail: err?.message || `Could not modify #${leg.copierTicket}` };
        }
      }),
    );

    const validResults = results.filter(Boolean);
    if (validResults.length > 0) {
      setActivity(appendCopyActivity(validResults));
      showBatchToast(summarizeCopyBatch('Synced SL/TP to', validResults));
    }
    return { results: validResults };
  }, [dropCopierSession, isDaemonCopierConnected]);

  /** Fan out full or proportional partial close on a Master position to linked Copier tickets. */
  const mirrorClosePosition = useCallback(async ({
    masterAccountId,
    masterTicket,
    masterCloseVolume = null,
    masterPositionVolume = null,
    silentToast = false,
  }) => {
    if (!masterTicket) return null;
    const key = String(masterTicket);
    const legs = (readCopyLinks()[key] || []).filter(
      (l) => !masterAccountId || l.masterAccountId === String(masterAccountId),
    );
    if (legs.length === 0) return null;

    const pool = readTerminalSessionPool().sessions;
    const closedTickets = new Set();
    const updatedVolumes = new Map();

    const results = await Promise.all(
      legs.map(async (leg) => {
        const baseEvent = {
          id: makeId('act'),
          timestamp: Date.now(),
          action: 'close',
          routeId: leg.routeId,
          masterTicket,
          copierAccountId: leg.copierAccountId,
          copierAccountName: leg.copierAccountName,
          symbol: leg.symbol,
          side: leg.side,
          volume: leg.copierVolume,
        };
        const cSess = pool[leg.copierAccountId];
        if (!cSess?.token) {
          if (isDaemonCopierConnected(leg.copierAccountId)) return null;
          return { ...baseEvent, status: 'skipped', detail: 'Copier session locked' };
        }

        const closeVol = computeCopierCloseVolume({
          masterCloseVolume,
          masterPositionVolume: masterPositionVolume || leg.masterVolume,
          copierPositionVolume: leg.copierVolume,
        });

        try {
          const cid = `copy-close-${leg.copierTicket}-${closeVol || 'full'}-${Date.now()}`;
          await closeTerminalPosition(cSess.token, leg.copierTicket, {
            ...(closeVol != null ? { volume: closeVol } : {}),
            clientOrderId: cid,
          });
          if (closeVol == null) {
            closedTickets.add(String(leg.copierTicket));
          } else {
            const nextCopierVol = Math.max(0, Number((leg.copierVolume - closeVol).toFixed(4)));
            const nextMasterVol = Math.max(0, Number(((masterPositionVolume || leg.masterVolume) - masterCloseVolume).toFixed(4)));
            updatedVolumes.set(String(leg.copierTicket), { copierVolume: nextCopierVol, masterVolume: nextMasterVol });
            void updateCopyLinkVolumesInDb(masterTicket, leg.copierTicket, {
              masterVolume: nextMasterVol,
              copierVolume: nextCopierVol,
            });
          }
          return {
            ...baseEvent,
            volume: closeVol ?? leg.copierVolume,
            status: 'copied',
            detail: closeVol != null
              ? `Partially closed ${closeVol} on #${leg.copierTicket}`
              : `Closed #${leg.copierTicket}`,
          };
        } catch (err) {
          if (isSessionExpiredError(err)) dropCopierSession(leg.copierAccountId);
          return { ...baseEvent, status: 'failed', detail: err?.message || `Could not close #${leg.copierTicket}` };
        }
      }),
    );

    if (closedTickets.size > 0 || updatedVolumes.size > 0) {
      const nextLinks = { ...readCopyLinks() };
      const remaining = (nextLinks[key] || [])
        .filter((l) => !closedTickets.has(String(l.copierTicket)))
        .map((l) => {
          const upd = updatedVolumes.get(String(l.copierTicket));
          return upd ? { ...l, ...upd } : l;
        });
      if (remaining.length > 0) nextLinks[key] = remaining;
      else delete nextLinks[key];
      setLinks(nextLinks);
      writeCopyLinks(nextLinks);
      if (closedTickets.size > 0) {
        void markCopyLinksStatusInDb(masterTicket, [...closedTickets], 'closed');
      }
    }

    const validResults = results.filter(Boolean);
    if (validResults.length > 0) {
      setActivity(appendCopyActivity(validResults));
    }
    const summary = summarizeCopyBatch('Closed on', validResults);
    if (!silentToast) showBatchToast(summary);
    return { results: validResults, summary };
  }, [dropCopierSession, isDaemonCopierConnected]);

  /** Fan out pending order cancellation on Master to linked Copier pending tickets. */
  const mirrorCancelOrder = useCallback(async ({
    masterAccountId,
    masterTicket,
    silentToast = false,
  }) => {
    if (!masterTicket) return null;
    const key = String(masterTicket);
    const legs = (readCopyLinks()[key] || []).filter(
      (l) => !masterAccountId || l.masterAccountId === String(masterAccountId),
    );
    if (legs.length === 0) return null;

    const pool = readTerminalSessionPool().sessions;
    const canceledTickets = new Set();

    const results = await Promise.all(
      legs.map(async (leg) => {
        const baseEvent = {
          id: makeId('act'),
          timestamp: Date.now(),
          action: 'cancel',
          routeId: leg.routeId,
          masterTicket,
          copierAccountId: leg.copierAccountId,
          copierAccountName: leg.copierAccountName,
          symbol: leg.symbol,
          side: leg.side,
          volume: leg.copierVolume,
        };
        const cSess = pool[leg.copierAccountId];
        if (!cSess?.token) {
          if (isDaemonCopierConnected(leg.copierAccountId)) return null;
          return { ...baseEvent, status: 'skipped', detail: 'Copier session locked' };
        }
        try {
          await cancelTerminalOrder(cSess.token, leg.copierTicket);
          canceledTickets.add(String(leg.copierTicket));
          return { ...baseEvent, status: 'copied', detail: `Canceled #${leg.copierTicket}` };
        } catch (err) {
          if (isSessionExpiredError(err)) dropCopierSession(leg.copierAccountId);
          return { ...baseEvent, status: 'failed', detail: err?.message || `Could not cancel #${leg.copierTicket}` };
        }
      }),
    );

    if (canceledTickets.size > 0) {
      const nextLinks = { ...readCopyLinks() };
      const remaining = (nextLinks[key] || []).filter((l) => !canceledTickets.has(String(l.copierTicket)));
      if (remaining.length > 0) nextLinks[key] = remaining;
      else delete nextLinks[key];
      setLinks(nextLinks);
      writeCopyLinks(nextLinks);
      void markCopyLinksStatusInDb(masterTicket, [...canceledTickets], 'canceled');
    }

    const validResults = results.filter(Boolean);
    if (validResults.length > 0) {
      setActivity(appendCopyActivity(validResults));
    }
    const summary = summarizeCopyBatch('Canceled on', validResults);
    if (!silentToast) showBatchToast(summary);
    return { results: validResults, summary };
  }, [dropCopierSession, isDaemonCopierConnected]);

  const getUnlockedCopierIdsForMaster = useCallback((masterAccountId) => {
    if (!masterAccountId || pausedRef.current) return [];
    const pool = readTerminalSessionPool().sessions;
    const ids = new Set();
    for (const r of routesRef.current) {
      if (r.enabled && r.masterAccountId === String(masterAccountId) && pool[r.copierAccountId]?.token) {
        ids.add(String(r.copierAccountId));
      }
    }
    return [...ids];
  }, []);

  const getUnlockedCopierIdsForTicket = useCallback((masterTicket, masterAccountId) => {
    if (!masterTicket) return [];
    const pool = readTerminalSessionPool().sessions;
    const legs = (readCopyLinks()[String(masterTicket)] || []).filter(
      (l) => !masterAccountId || l.masterAccountId === String(masterAccountId),
    );
    const ids = new Set();
    for (const leg of legs) {
      if (pool[leg.copierAccountId]?.token) ids.add(String(leg.copierAccountId));
    }
    return [...ids];
  }, []);

  const hasUnlockedCopierForMaster = useCallback((masterAccountId) => {
    return getUnlockedCopierIdsForMaster(masterAccountId).length > 0;
  }, [getUnlockedCopierIdsForMaster]);

  return {
    routes,
    globalPaused,
    pauseBusy,
    fastMode,
    cloudSynced,
    copierSessions,
    links,
    activity,
    busyCopierId,
    mirrorStatus,
    setGlobalPaused,
    setFastMode,
    saveRoute,
    toggleRoute,
    deleteRoute,
    unlockCopier,
    lockCopier,
    lockAllCopiers,
    dropCopierSession,
    clearActivity,
    removeLink,
    refreshMirrorStatus,
    refreshCloudLinks,
    nudgeMirrorSync,
    hasUnlockedCopierForMaster,
    getUnlockedCopierIdsForMaster,
    getUnlockedCopierIdsForTicket,
    prewarmCopierSpecs,
    executeSimultaneousOrder,
    mirrorOpenOrder,
    mirrorModifyPosition,
    mirrorClosePosition,
    mirrorCancelOrder,
  };
}
