import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  cancelTerminalOrder,
  closeTerminalPosition,
  getTerminalSymbolSpec,
  lockTerminalSession,
  modifyTerminalPosition,
  placeTerminalOrder,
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
  readCopierSessions,
  readCopyActivity,
  readCopyLinks,
  readCopyPaused,
  readCopyRoutes,
  writeCopierSessions,
  writeCopyLinks,
  writeCopyPaused,
  writeCopyRoutes,
} from '../../../lib/copyTrading/copyStore';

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

/**
 * Multi-Account Desk Copy Trader controller.
 * Keeps copy routes, RAM-only copier MT5 sessions, open ticket links, and activity log
 * synchronized across CopyTraderPage and Trade Terminal (ChartPage).
 */
export default function useCopyTrader() {
  const [routes, setRoutes] = useState(() => readCopyRoutes());
  const [globalPaused, setGlobalPausedState] = useState(() => readCopyPaused());
  const [copierSessions, setCopierSessions] = useState(() => readCopierSessions());
  const [links, setLinks] = useState(() => readCopyLinks());
  const [activity, setActivity] = useState(() => readCopyActivity());
  const [busyCopierId, setBusyCopierId] = useState('');

  const routesRef = useRef(routes);
  const pausedRef = useRef(globalPaused);
  const sessionsRef = useRef(copierSessions);
  const linksRef = useRef(links);
  routesRef.current = routes;
  pausedRef.current = globalPaused;
  sessionsRef.current = copierSessions;
  linksRef.current = links;

  // Keep multiple mounted consumers (ChartPage + CopyTraderPage) in sync
  useEffect(() => {
    function syncFromStore() {
      setRoutes(readCopyRoutes());
      setGlobalPausedState(readCopyPaused());
      setCopierSessions(readCopierSessions());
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

  const setGlobalPaused = useCallback((paused) => {
    const next = Boolean(paused);
    setGlobalPausedState(next);
    writeCopyPaused(next);
    toast.info(next ? 'Copy trading paused — Master trades will not mirror.' : 'Copy trading resumed.');
  }, []);

  const saveRoute = useCallback((input) => {
    const current = readCopyRoutes();
    const editingId = input?.id || null;
    const check = detectCircularRoute(current, input.masterAccountId, input.copierAccountId, editingId);
    if (!check.valid) {
      throw new Error(check.reason);
    }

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
    return normalized;
  }, []);

  const toggleRoute = useCallback((routeId) => {
    const current = readCopyRoutes();
    const next = current.map((r) => (r.id === routeId ? { ...r, enabled: !r.enabled, updatedAt: Date.now() } : r));
    setRoutes(next);
    writeCopyRoutes(next);
  }, []);

  const deleteRoute = useCallback((routeId) => {
    const current = readCopyRoutes();
    const next = current.filter((r) => r.id !== routeId);
    setRoutes(next);
    writeCopyRoutes(next);
    toast.info('Removed copy route.');
  }, []);

  const removeExpiredCopierSession = useCallback((terminalAccountId) => {
    const cur = { ...readCopierSessions() };
    if (!cur[terminalAccountId]) return;
    delete cur[terminalAccountId];
    setCopierSessions(cur);
    writeCopierSessions(cur);
  }, []);

  const unlockCopier = useCallback(async ({ terminalAccountId, masterPassword, login, server, acceptedDisclaimer }) => {
    setBusyCopierId(terminalAccountId);
    try {
      const res = await unlockTerminalSession({
        terminalAccountId,
        masterPassword,
        login,
        server,
        acceptedDisclaimer,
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
      const next = { ...readCopierSessions(), [terminalAccountId]: entry };
      setCopierSessions(next);
      writeCopierSessions(next);
      toast.success(`Copier unlocked · ${entry.accountName}`);
      return entry;
    } finally {
      setBusyCopierId('');
    }
  }, []);

  const lockCopier = useCallback(async (terminalAccountId) => {
    const cur = readCopierSessions();
    const entry = cur[terminalAccountId];
    if (!entry) return;
    setBusyCopierId(terminalAccountId);
    try {
      const next = { ...cur };
      delete next[terminalAccountId];
      setCopierSessions(next);
      writeCopierSessions(next);
      if (entry.token) await lockTerminalSession(entry.token);
      toast.info(`Locked copier · ${entry.accountName}`);
    } finally {
      setBusyCopierId('');
    }
  }, []);

  const lockAllCopiers = useCallback(async () => {
    const cur = readCopierSessions();
    const entries = Object.values(cur);
    if (!entries.length) return;
    setCopierSessions({});
    writeCopierSessions({});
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
  }, []);

  /**
   * Fan out a newly filled/placed Master order in parallel to all active unlocked Copiers.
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

    const currentSessions = readCopierSessions();
    const masterTicket = masterResult?.mt5_ticket ?? null;
    const masterFillPrice = Number(masterResult?.filled_price) || Number(masterResult?.price) || Number(masterPayload?.price) || 0;
    const masterVolume = Number(masterResult?.volume) || Number(masterPayload?.volume) || 0;

    const results = await Promise.all(
      activeRoutes.map(async (route) => {
        const cSess = currentSessions[route.copierAccountId];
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
          return {
            ...baseEvent,
            volume: 0,
            status: 'skipped',
            detail: 'Copier session locked — unlock in Copy Trader',
          };
        }

        try {
          const copierSpec = await getTerminalSymbolSpec(cSess.token, masterPayload.symbol);

          const guard = checkSlippageGuard({
            side: baseEvent.side,
            orderType: masterPayload.order_type || 'market',
            masterPrice: masterFillPrice,
            copierQuote: copierSpec,
            maxSlippagePips: route.maxSlippagePips,
            spec: copierSpec,
          });
          if (guard.blocked) {
            return {
              ...baseEvent,
              volume: 0,
              status: 'skipped',
              detail: guard.reason,
            };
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
            return {
              ...baseEvent,
              volume: 0,
              status: 'skipped',
              detail: volCalc.reason || 'Computed lot below minimum',
            };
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
          if (isSessionExpiredError(err)) {
            removeExpiredCopierSession(route.copierAccountId);
          }
          return {
            ...baseEvent,
            volume: 0,
            status: 'failed',
            detail: err?.message || 'Broker rejected copier order',
          };
        }
      }),
    );

    // Save new master_ticket -> copier_ticket links
    const newLinks = results.map((r) => r.link).filter(Boolean);
    if (masterTicket && newLinks.length > 0) {
      const nextLinks = { ...readCopyLinks() };
      const key = String(masterTicket);
      nextLinks[key] = [...(nextLinks[key] || []), ...newLinks];
      setLinks(nextLinks);
      writeCopyLinks(nextLinks);
    }

    const cleanEntries = results.map(({ link: _ignored, ...rest }) => rest);
    setActivity(appendCopyActivity(cleanEntries));

    const summary = summarizeCopyBatch('Copied to', results);
    showBatchToast(summary);
    return { results, summary };
  }, [removeExpiredCopierSession]);

  /**
   * Fan out SL/TP modifications on a Master position to all linked open Copier tickets.
   */
  const mirrorModifyPosition = useCallback(async ({
    masterAccountId,
    masterTicket,
    masterPos = null,
    sl,
    tp,
  }) => {
    if (!masterTicket || pausedRef.current) return null;
    const legs = (readCopyLinks()[String(masterTicket)] || []).filter(
      (l) => !masterAccountId || l.masterAccountId === String(masterAccountId),
    );
    if (legs.length === 0) return null;

    const currentSessions = readCopierSessions();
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
        const cSess = currentSessions[leg.copierAccountId];
        if (!cSess?.token) {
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
          return {
            ...baseEvent,
            status: 'copied',
            detail: `Synced SL/TP on #${leg.copierTicket}`,
          };
        } catch (err) {
          if (isSessionExpiredError(err)) removeExpiredCopierSession(leg.copierAccountId);
          return {
            ...baseEvent,
            status: 'failed',
            detail: err?.message || `Could not modify #${leg.copierTicket}`,
          };
        }
      }),
    );

    setActivity(appendCopyActivity(results));
    const summary = summarizeCopyBatch('Synced SL/TP to', results);
    showBatchToast(summary);
    return { results, summary };
  }, [removeExpiredCopierSession]);

  /**
   * Fan out full or proportional partial close on a Master position to linked Copier tickets.
   */
  const mirrorClosePosition = useCallback(async ({
    masterAccountId,
    masterTicket,
    masterCloseVolume = null,
    masterPositionVolume = null,
    silentToast = false,
  }) => {
    if (!masterTicket || pausedRef.current) return null;
    const key = String(masterTicket);
    const allLegs = readCopyLinks()[key] || [];
    const legs = allLegs.filter((l) => !masterAccountId || l.masterAccountId === String(masterAccountId));
    if (legs.length === 0) return null;

    const currentSessions = readCopierSessions();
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
        const cSess = currentSessions[leg.copierAccountId];
        if (!cSess?.token) {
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
            updatedVolumes.set(String(leg.copierTicket), {
              copierVolume: Math.max(0, Number((leg.copierVolume - closeVol).toFixed(4))),
              masterVolume: Math.max(0, Number(((masterPositionVolume || leg.masterVolume) - masterCloseVolume).toFixed(4))),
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
          if (isSessionExpiredError(err)) removeExpiredCopierSession(leg.copierAccountId);
          return {
            ...baseEvent,
            status: 'failed',
            detail: err?.message || `Could not close #${leg.copierTicket}`,
          };
        }
      }),
    );

    // Update or remove closed links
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
    }

    setActivity(appendCopyActivity(results));
    const summary = summarizeCopyBatch('Closed on', results);
    if (!silentToast) showBatchToast(summary);
    return { results, summary };
  }, [removeExpiredCopierSession]);

  /**
   * Fan out pending order cancellation on Master to linked Copier pending tickets.
   */
  const mirrorCancelOrder = useCallback(async ({
    masterAccountId,
    masterTicket,
    silentToast = false,
  }) => {
    if (!masterTicket || pausedRef.current) return null;
    const key = String(masterTicket);
    const legs = (readCopyLinks()[key] || []).filter(
      (l) => !masterAccountId || l.masterAccountId === String(masterAccountId),
    );
    if (legs.length === 0) return null;

    const currentSessions = readCopierSessions();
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
        const cSess = currentSessions[leg.copierAccountId];
        if (!cSess?.token) {
          return { ...baseEvent, status: 'skipped', detail: 'Copier session locked' };
        }
        try {
          await cancelTerminalOrder(cSess.token, leg.copierTicket);
          canceledTickets.add(String(leg.copierTicket));
          return {
            ...baseEvent,
            status: 'copied',
            detail: `Canceled #${leg.copierTicket}`,
          };
        } catch (err) {
          if (isSessionExpiredError(err)) removeExpiredCopierSession(leg.copierAccountId);
          return {
            ...baseEvent,
            status: 'failed',
            detail: err?.message || `Could not cancel #${leg.copierTicket}`,
          };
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
    }

    setActivity(appendCopyActivity(results));
    const summary = summarizeCopyBatch('Canceled on', results);
    if (!silentToast) showBatchToast(summary);
    return { results, summary };
  }, [removeExpiredCopierSession]);

  return {
    routes,
    globalPaused,
    copierSessions,
    links,
    activity,
    busyCopierId,
    setGlobalPaused,
    saveRoute,
    toggleRoute,
    deleteRoute,
    unlockCopier,
    lockCopier,
    lockAllCopiers,
    dropCopierSession: removeExpiredCopierSession,
    clearActivity,
    removeLink,
    mirrorOpenOrder,
    mirrorModifyPosition,
    mirrorClosePosition,
    mirrorCancelOrder,
  };
}
