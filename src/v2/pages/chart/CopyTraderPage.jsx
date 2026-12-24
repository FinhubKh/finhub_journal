import { useEffect, useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuArrowRight,
  LuChartCandlestick,
  LuCopy,
  LuLink2,
  LuLock,
  LuLockOpen,
  LuPause,
  LuPencil,
  LuPlay,
  LuPlus,
  LuRefreshCw,
  LuShieldCheck,
  LuSmartphone,
  LuTrash2,
  LuWallet,
} from 'react-icons/lu';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import {
  DEFAULT_COPY_RULE,
  LOT_MODES,
  computeCopyVolume,
  detectCircularRoute,
} from '../../../lib/copyTrading/copier';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import Field from '../../ui/Field';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import Switch from '../../ui/Switch';
import TerminalUnlockModal from './TerminalUnlockModal';
import useCopyTrader from './useCopyTrader';
import useTradingTerminal from './useTradingTerminal';
import './copyTrader.css';

const SPEED_MODES = [
  { id: 'fast', label: 'Fast parallel' },
  { id: 'guard', label: 'Slippage guard' },
];

function fmtMoney(val, currency = 'USD') {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  const prefix = currency === 'USD' ? '$' : `${currency} `;
  return `${prefix}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtRelTime(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

function lotSummaryText(route) {
  if (route.lotMode === 'fixed') return `Fixed ${route.fixedLot} lots`;
  if (route.lotMode === 'equity_ratio') return 'Equity ratio';
  return `${route.multiplier}× master lot`;
}

function RouteEditorModal({
  open,
  editingRoute,
  terminalAccounts,
  existingRoutes,
  masterSession,
  masterAccountInfo,
  copierSessions,
  onClose,
  onSave,
}) {
  const uid = useId();
  const [masterId, setMasterId] = useState(
    () => editingRoute?.masterAccountId || masterSession?.terminalAccountId || terminalAccounts[0]?.id || '',
  );
  const [copierId, setCopierId] = useState(() => {
    if (editingRoute?.copierAccountId) return editingRoute.copierAccountId;
    const defMaster = masterSession?.terminalAccountId || terminalAccounts[0]?.id || '';
    return terminalAccounts.find((a) => a.id !== defMaster)?.id || '';
  });
  const [lotMode, setLotMode] = useState(() => editingRoute?.lotMode || DEFAULT_COPY_RULE.lotMode);
  const [multiplier, setMultiplier] = useState(() => String(editingRoute?.multiplier ?? DEFAULT_COPY_RULE.multiplier));
  const [fixedLot, setFixedLot] = useState(() => String(editingRoute?.fixedLot ?? DEFAULT_COPY_RULE.fixedLot));
  const [maxLot, setMaxLot] = useState(() => String(editingRoute?.maxLot ?? DEFAULT_COPY_RULE.maxLot));
  const [maxSlippagePips, setMaxSlippagePips] = useState(
    () => String(editingRoute?.maxSlippagePips ?? DEFAULT_COPY_RULE.maxSlippagePips),
  );
  const [copySlTp, setCopySlTp] = useState(() => editingRoute?.copySlTp !== false);
  const [invertSide, setInvertSide] = useState(() => Boolean(editingRoute?.invertSide));
  const [skipBelowMin, setSkipBelowMin] = useState(() => Boolean(editingRoute?.skipBelowMin));
  const [error, setError] = useState('');

  const accountOptions = useMemo(
    () => terminalAccounts.map((a) => ({ value: a.id, label: `${a.label} (${a.login} · ${a.server})` })),
    [terminalAccounts],
  );

  const cycleCheck = useMemo(
    () => detectCircularRoute(existingRoutes, masterId, copierId, editingRoute?.id || null),
    [existingRoutes, masterId, copierId, editingRoute?.id],
  );

  const previewCalc = useMemo(() => {
    const sampleMasterLot = 0.1;
    const mInfo = masterSession?.terminalAccountId === masterId ? masterAccountInfo : null;
    const cInfo = copierSessions[copierId] || null;
    return computeCopyVolume({
      masterVolume: sampleMasterLot,
      rule: {
        lotMode,
        multiplier: Number(multiplier) || 1,
        fixedLot: Number(fixedLot) || 0.01,
        maxLot: Number(maxLot) || 0,
        skipBelowMin,
      },
      masterAccount: mInfo,
      copierAccount: cInfo,
    });
  }, [lotMode, multiplier, fixedLot, maxLot, skipBelowMin, masterId, copierId, masterSession, masterAccountInfo, copierSessions]);

  function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!cycleCheck.valid) {
      setError(cycleCheck.reason);
      return;
    }
    try {
      onSave({
        id: editingRoute?.id || null,
        masterAccountId: masterId,
        copierAccountId: copierId,
        enabled: editingRoute ? editingRoute.enabled : true,
        lotMode,
        multiplier: Number(multiplier) || 1,
        fixedLot: Number(fixedLot) || 0.01,
        maxLot: Math.max(0, Number(maxLot) || 0),
        maxSlippagePips: Math.max(0, Number(maxSlippagePips) || 0),
        copySlTp,
        invertSide,
        skipBelowMin,
        createdAt: editingRoute?.createdAt,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not save copy route');
    }
  }

  const slTpId = `${uid}-sltp`;
  const invertId = `${uid}-invert`;
  const skipMinId = `${uid}-skipmin`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingRoute ? 'Edit copy route' : 'New copy route'}
      size="md"
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={handleSubmit} disabled={!cycleCheck.valid}>
            {editingRoute ? 'Save changes' : 'Create route'}
          </Button>
        </>
      )}
    >
      <form className="cp-form" onSubmit={handleSubmit}>
        <div className="cp-form__pair">
          <Field label="Master account (source)">
            <Select
              aria-label="Master account"
              value={masterId}
              onChange={(e) => setMasterId(e.target.value)}
              options={accountOptions}
            />
          </Field>
          <Field label="Copier account (target)">
            <Select
              aria-label="Copier account"
              value={copierId}
              onChange={(e) => setCopierId(e.target.value)}
              options={accountOptions}
            />
          </Field>
        </div>

        <div className="cp-form__section">
          <span className="cp-form__label">Lot sizing mode</span>
          <Seg label="Lot sizing mode" options={LOT_MODES} value={lotMode} onChange={setLotMode} />
        </div>

        <div className="cp-form__grid">
          {lotMode === 'fixed' ? (
            <Field label="Fixed lot size">
              <Input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={fixedLot}
                onChange={(e) => setFixedLot(e.target.value)}
              />
            </Field>
          ) : lotMode === 'multiplier' ? (
            <Field label="Lot multiplier (×)">
              <Input
                type="number"
                inputMode="decimal"
                min="0.05"
                step="0.1"
                value={multiplier}
                onChange={(e) => setMultiplier(e.target.value)}
              />
            </Field>
          ) : (
            <Field label="Fallback multiplier (if locked)">
              <Input
                type="number"
                inputMode="decimal"
                min="0.05"
                step="0.1"
                value={multiplier}
                onChange={(e) => setMultiplier(e.target.value)}
              />
            </Field>
          )}

          <Field label="Max lot cap">
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.1"
              value={maxLot}
              onChange={(e) => setMaxLot(e.target.value)}
              placeholder="0 = no cap"
            />
          </Field>

          <Field label="Max slippage (pips)">
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.5"
              value={maxSlippagePips}
              onChange={(e) => setMaxSlippagePips(e.target.value)}
              placeholder="0 = off"
            />
          </Field>
        </div>

        <div className="cp-preview cp-num">
          <span>Sample sizing:</span>
          <strong>
            Master 0.10 lots →{' '}
            {previewCalc.skipped
              ? 'Skipped (below broker min)'
              : `${previewCalc.volume.toFixed(2)} lots${previewCalc.clampedToMax ? ' (capped)' : ''}`}
          </strong>
        </div>

        <div className="cp-switches">
          <div className="cp-switch-row">
            <div className="cp-switch-row__text">
              <span id={slTpId} className="cp-switch-row__title">Copy Stop Loss &amp; Take Profit</span>
              <span className="cp-switch-row__sub">Mirror SL/TP on entry and keep live modifications in sync.</span>
            </div>
            <Switch checked={copySlTp} onChange={setCopySlTp} labelledBy={slTpId} />
          </div>

          <div className="cp-switch-row">
            <div className="cp-switch-row__text">
              <span id={invertId} className="cp-switch-row__title">Reverse copy (invert direction)</span>
              <span className="cp-switch-row__sub">Master BUY opens copier SELL and mirrors SL/TP distance.</span>
            </div>
            <Switch checked={invertSide} onChange={setInvertSide} labelledBy={invertId} />
          </div>

          <div className="cp-switch-row">
            <div className="cp-switch-row__text">
              <span id={skipMinId} className="cp-switch-row__title">Skip if computed lot is below broker min</span>
              <span className="cp-switch-row__sub">When off, small computed lots round up to 0.01 min lot.</span>
            </div>
            <Switch checked={skipBelowMin} onChange={setSkipBelowMin} labelledBy={skipMinId} />
          </div>
        </div>

        {error || !cycleCheck.valid ? (
          <p className="cp-form__error" role="alert">{error || cycleCheck.reason}</p>
        ) : null}
      </form>
    </Modal>
  );
}

export default function CopyTraderPage() {
  const navigate = useNavigate();
  const term = useTradingTerminal({ symbolId: '' });
  const copier = useCopyTrader();

  const [routeModal, setRouteModal] = useState({ open: false, route: null });
  const [unlockTarget, setUnlockTarget] = useState({ open: false, role: 'copier', accountId: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const accountsById = useMemo(
    () => new Map(term.terminalAccounts.map((a) => [a.id, a])),
    [term.terminalAccounts],
  );

  // Poll 24/7 VPS MT5 CopyMirrorDaemon status while Copy Trader is open
  useEffect(() => {
    void copier.refreshMirrorStatus();
    const id = setInterval(() => {
      void copier.refreshMirrorStatus();
    }, 8000);
    return () => clearInterval(id);
  }, [copier.refreshMirrorStatus]);

  const daemonMastersById = useMemo(
    () => new Map((copier.mirrorStatus?.watched_masters || []).map((m) => [m.account_id, m])),
    [copier.mirrorStatus],
  );
  const daemonCopiersById = useMemo(
    () => new Map((copier.mirrorStatus?.copiers || []).map((c) => [c.account_id, c])),
    [copier.mirrorStatus],
  );

  const daemonArmedCount = useMemo(
    () => (copier.mirrorStatus?.watched_masters || []).filter((m) => m.connected && m.armed).length,
    [copier.mirrorStatus],
  );
  const daemonLiveCopierCount = useMemo(
    () => (copier.mirrorStatus?.copiers || []).filter((c) => c.connected).length,
    [copier.mirrorStatus],
  );

  const unlockedCopierCount = useMemo(() => {
    const copierIds = new Set(copier.routes.map((r) => r.copierAccountId));
    return [...copierIds].filter(
      (id) => Boolean(copier.copierSessions[id]?.token) || Boolean(daemonCopiersById.get(id)?.connected),
    ).length;
  }, [copier.routes, copier.copierSessions, daemonCopiersById]);

  const combinedActivity = useMemo(() => {
    const serverEvents = (copier.mirrorStatus?.recent_events || []).map((ev, idx) => {
      const cAcc = accountsById.get(ev.copier_account_id);
      const st = ev.status === 'ok' ? 'copied' : ev.status === 'skipped' ? 'skipped' : 'failed';
      return {
        id: `srv-${ev.ts}-${ev.master_ticket || idx}-${ev.copier_account_id || ''}`,
        timestamp: ev.ts,
        action: ev.action || 'open',
        symbol: ev.symbol || '—',
        volume: Number(ev.volume) || 0,
        status: st,
        source: 'mt5_external',
        copierAccountName: cAcc?.label || (ev.copier_account_id ? `Account ${String(ev.copier_account_id).slice(0, 6)}` : 'Copier'),
        detail: ev.detail || '',
      };
    });
    const localEvents = (copier.activity || []).map((a) => ({ ...a, source: a.source || 'desk' }));
    return [...serverEvents, ...localEvents]
      .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
      .slice(0, 25);
  }, [copier.activity, copier.mirrorStatus, accountsById]);

  const openLinksList = useMemo(() => {
    const out = [];
    for (const [masterTicket, legs] of Object.entries(copier.links)) {
      for (const leg of legs) {
        out.push({ masterTicket, ...leg });
      }
    }
    return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [copier.links]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([
        term.refreshTerminalAccounts(),
        term.refreshHealth(),
        copier.nudgeMirrorSync(),
        copier.refreshMirrorStatus(),
        copier.refreshCloudLinks(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleUnlockFromModal(payload) {
    if (unlockTarget.role === 'master') {
      const res = await term.unlock(payload);
      void copier.nudgeMirrorSync();
      return res;
    }
    const res = await copier.unlockCopier(payload);
    void term.refreshHealth();
    return res;
  }

  const poolOk = term.poolHealth?.ok === true;
  const poolOffline = term.poolHealth && term.poolHealth.ok === false;
  const autoProvision = Boolean(term.poolHealth?.auto_provision || copier.mirrorStatus?.slots?.auto_provision);
  const activeSlotCount = Number(term.poolHealth?.active_sessions ?? copier.mirrorStatus?.slots?.active_sessions ?? 0);
  const daemonOnline = Boolean(copier.mirrorStatus?.daemon_running);
  const hasEnoughAccounts = term.terminalAccounts.length >= 2;

  return (
    <div className="cp-page">
      <header className="cp-toolbar">
        <div className="cp-toolbar__left">
          <div
            className="cp-status"
            data-state={
              copier.globalPaused
                ? 'paused'
                : daemonArmedCount > 0 || unlockedCopierCount > 0
                  ? 'live'
                  : 'idle'
            }
          >
            <span className="cp-status__dot" aria-hidden="true" />
            <span className="cp-status__label">
              {copier.globalPaused
                ? 'Paused'
                : daemonArmedCount > 0
                  ? `24/7 MT5 Sync Live · ${daemonArmedCount} master${daemonArmedCount === 1 ? '' : 's'}, ${daemonLiveCopierCount} copier${daemonLiveCopierCount === 1 ? '' : 's'}`
                  : unlockedCopierCount > 0
                    ? `${unlockedCopierCount} copier${unlockedCopierCount === 1 ? '' : 's'} live`
                    : 'Multi-Account MT5 Copier'}
            </span>
          </div>

          {poolOk ? (
            <span className="cp-slots cp-num">
              {autoProvision
                ? `Auto-scaling · ${activeSlotCount} active`
                : `${term.poolHealth.available_slots}/${term.poolHealth.max_slots} bridge slots free`}
            </span>
          ) : poolOffline ? (
            <span className="cp-slots cp-slots--bad">Trade bridge offline</span>
          ) : null}
        </div>

        <div className="cp-toolbar__right">
          {copier.routes.length > 0 ? (
            <Button
              variant="ghost"
              className={`cp-kill-btn${copier.globalPaused ? ' is-paused' : ''}`}
              onClick={() => copier.setGlobalPaused(!copier.globalPaused)}
            >
              {copier.globalPaused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
              <span>{copier.globalPaused ? 'Resume Copying' : 'Pause All'}</span>
            </Button>
          ) : null}

          {unlockedCopierCount > 0 ? (
            <Button
              variant="ghost"
              onClick={() => void copier.lockAllCopiers(term.session?.terminalAccountId || '').then(() => term.refreshHealth())}
            >
              <LuLock aria-hidden="true" />
              <span>Lock Copiers</span>
            </Button>
          ) : null}

          <IconButton label="Refresh bridge and accounts" disabled={refreshing} onClick={handleRefresh}>
            <LuRefreshCw className={refreshing ? 'cp-spin' : undefined} aria-hidden="true" />
          </IconButton>

          <Button variant="ghost" onClick={() => navigate(`${V2_DASHBOARD}/chart`)}>
            <LuChartCandlestick aria-hidden="true" />
            <span>Open Terminal</span>
          </Button>

          <Button
            variant="primary"
            disabled={!hasEnoughAccounts}
            onClick={() => setRouteModal({ open: true, route: null })}
          >
            <LuPlus aria-hidden="true" />
            <span>Add Copy Route</span>
          </Button>
        </div>
      </header>

      {term.accountsLoading && term.terminalAccounts.length === 0 ? (
        <div className="v2-glass cp-card" aria-busy="true">
          <div className="cp-skel">
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        </div>
      ) : !hasEnoughAccounts ? (
        <GlassCard className="cp-empty">
          <span className="cp-empty__icon">
            <LuCopy aria-hidden="true" />
          </span>
          <h2 className="cp-empty__title">Add at least 2 MT5 Trade Accounts to start copying</h2>
          <p className="cp-empty__copy">
            Save your Master account and at least one Copier account under Terminal Accounts.
            When you place, modify, or close a trade in FinhubKH Trade Terminal, all unlocked copiers mirror it in parallel.
          </p>
          <Button variant="primary" onClick={() => navigate(`${V2_DASHBOARD}/chart/accounts`)}>
            <LuWallet aria-hidden="true" />
            <span>Go to Terminal Accounts</span>
          </Button>
        </GlassCard>
      ) : copier.routes.length === 0 ? (
        <GlassCard className="cp-empty">
          <span className="cp-empty__icon">
            <LuCopy aria-hidden="true" />
          </span>
          <h2 className="cp-empty__title">No copy routes configured yet</h2>
          <p className="cp-empty__copy">
            Link a Master account to one or more Copier accounts with custom lot sizing (multiplier, fixed lot, or equity ratio),
            max lot caps, and slippage protection.
          </p>
          <Button variant="primary" onClick={() => setRouteModal({ open: true, route: null })}>
            <LuPlus aria-hidden="true" />
            <span>Create first copy route</span>
          </Button>
        </GlassCard>
      ) : (
        <section className="v2-glass cp-card" aria-label="Configured copy trading routes">
          <div className="cp-card__head">
            <div>
              <h2 className="cp-card__title">Copy Routes</h2>
              <p className="cp-card__sub">
                {daemonOnline
                  ? '24/7 MT5 Phone & Desk Sync active — trades placed on MT5 mobile, MT5 desktop, or Finhub Desk mirror to all enabled Copiers automatically.'
                  : copier.fastMode
                    ? 'Fast parallel mode: Master & unlocked Copiers fire together with pre-warmed specs.'
                    : 'Slippage guard mode: Copiers verify Master fill price before entering.'}
              </p>
            </div>
            <div className="cp-card__head-right">
              <Seg
                label="Copy speed mode"
                options={SPEED_MODES}
                value={copier.fastMode ? 'fast' : 'guard'}
                onChange={(v) => copier.setFastMode(v === 'fast')}
              />
              <span className="cp-card__count cp-num">
                {copier.routes.filter((r) => r.enabled).length}/{copier.routes.length} enabled
                {copier.cloudSynced ? ' · Synced' : ''}
              </span>
            </div>
          </div>

          <div className="cp-routes">
            {copier.routes.map((route) => {
              const masterAcc = accountsById.get(route.masterAccountId);
              const copierAcc = accountsById.get(route.copierAccountId);
              const dMaster = daemonMastersById.get(route.masterAccountId) || null;
              const dCopier = daemonCopiersById.get(route.copierAccountId) || null;
              const masterLive = term.connected && term.session?.terminalAccountId === route.masterAccountId;
              const masterUnlocked = Boolean(term.unlockedSessions?.[route.masterAccountId]?.token);
              const masterDaemonLive = Boolean(dMaster?.connected && dMaster?.armed);
              const copierSess = copier.copierSessions[route.copierAccountId] || null;
              const copierLive = Boolean(copierSess?.token);
              const copierDaemonLive = Boolean(dCopier?.connected);
              const copierBusy = copier.busyCopierId === route.copierAccountId;
              const masterLogo = resolveBrokerLogo(masterAcc?.broker, masterAcc?.server);
              const copierLogo = resolveBrokerLogo(copierAcc?.broker, copierAcc?.server);
              const copierBal = copierSess ? fmtMoney(copierSess.equity || copierSess.balance, copierSess.currency) : null;
              const phoneSyncReady = route.enabled && masterDaemonLive && copierDaemonLive;
              const needsSavedCreds = route.enabled && (!masterAcc?.has_saved_credentials || !copierAcc?.has_saved_credentials);

              return (
                <div
                  key={route.id}
                  className="cp-route"
                  data-disabled={!route.enabled || copier.globalPaused || undefined}
                >
                  <div className="cp-route__flow">
                    <div className="cp-acc">
                      <span className="kc-broker-ava cp-ava"><img src={masterLogo} alt="" /></span>
                      <div className="cp-acc__body">
                        <div className="cp-acc__top">
                          <span className="cp-acc__role">Master</span>
                          <strong className="cp-acc__name">{masterAcc?.label || 'Removed account'}</strong>
                          {masterLive ? (
                            <span className="cp-pill cp-pill--live">Active Master</span>
                          ) : masterDaemonLive ? (
                            <span className="cp-pill cp-pill--live">24/7 Watching</span>
                          ) : masterUnlocked ? (
                            <button
                              type="button"
                              className="cp-inline-action"
                              onClick={() => term.switchAccount(route.masterAccountId)}
                            >
                              Switch to Master
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="cp-inline-action"
                              onClick={() => setUnlockTarget({ open: true, role: 'master', accountId: route.masterAccountId })}
                            >
                              {masterAcc?.has_saved_credentials ? '1-Click Unlock' : 'Save login'}
                            </button>
                          )}
                        </div>
                        <span className="cp-acc__meta cp-num">
                          {masterAcc ? `#${masterAcc.login} · ${masterAcc.server}` : 'Account missing'}
                          {dMaster?.last_error ? ` · ${dMaster.last_error}` : ''}
                        </span>
                      </div>
                    </div>

                    <LuArrowRight className="cp-arrow" aria-hidden="true" />

                    <div className="cp-acc">
                      <span className="kc-broker-ava cp-ava"><img src={copierLogo} alt="" /></span>
                      <div className="cp-acc__body">
                        <div className="cp-acc__top">
                          <span className="cp-acc__role">Copier</span>
                          <strong className="cp-acc__name">{copierAcc?.label || 'Removed account'}</strong>
                          {copierLive ? (
                            <span className="cp-pill cp-pill--live">
                              Live{copierBal ? ` · ${copierBal}` : ''}
                            </span>
                          ) : copierDaemonLive ? (
                            <span className="cp-pill cp-pill--live">24/7 Ready</span>
                          ) : (
                            <span className="cp-pill cp-pill--locked">Locked</span>
                          )}
                        </div>
                        <span className="cp-acc__meta cp-num">
                          {copierAcc ? `#${copierAcc.login} · ${copierAcc.server}` : 'Account missing'}
                          {dCopier?.last_error ? ` · ${dCopier.last_error}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="cp-route__rules cp-num">
                    {phoneSyncReady ? (
                      <span className="cp-chip cp-chip--live">
                        <LuSmartphone aria-hidden="true" /> MT5 Phone 24/7
                      </span>
                    ) : needsSavedCreds ? (
                      <span className="cp-chip cp-chip--warn">Save login on both for MT5 phone sync</span>
                    ) : null}
                    <span className="cp-chip">{lotSummaryText(route)}</span>
                    {route.maxLot > 0 ? <span className="cp-chip">Max {route.maxLot} lots</span> : null}
                    <span className="cp-chip">{route.copySlTp ? 'SL/TP synced' : 'No SL/TP'}</span>
                    {route.maxSlippagePips > 0 ? <span className="cp-chip">≤ {route.maxSlippagePips}p slip</span> : null}
                    {route.invertSide ? <span className="cp-chip cp-chip--warn">Reverse</span> : null}
                  </div>

                  <div className="cp-route__actions">
                    {copierLive ? (
                      <Button
                        variant="ghost"
                        disabled={copierBusy}
                        onClick={() => void copier.lockCopier(route.copierAccountId).then(() => term.refreshHealth())}
                      >
                        <LuLock aria-hidden="true" />
                        <span>Lock</span>
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        disabled={!copierAcc || copierBusy}
                        onClick={() => setUnlockTarget({ open: true, role: 'copier', accountId: route.copierAccountId })}
                      >
                        <LuLockOpen aria-hidden="true" />
                        <span>Unlock Copier</span>
                      </Button>
                    )}

                    <Switch
                      checked={route.enabled}
                      onChange={() => copier.toggleRoute(route.id)}
                      label={`Enable copy route to ${copierAcc?.label || 'copier'}`}
                    />

                    <IconButton
                      label="Edit copy route"
                      onClick={() => setRouteModal({ open: true, route })}
                    >
                      <LuPencil aria-hidden="true" />
                    </IconButton>

                    <IconButton
                      label="Delete copy route"
                      className="cp-danger"
                      onClick={() => setDeleteTarget(route)}
                    >
                      <LuTrash2 aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="cp-bottom">
        <GlassCard
          title="Linked open tickets"
          actions={<span className="cp-meta cp-num">{openLinksList.length} synced</span>}
        >
          {openLinksList.length === 0 ? (
            <p className="cp-empty-sm">
              No active linked tickets yet. Entries copied from Master appear here so SL/TP edits and closes stay synced.
            </p>
          ) : (
            <div className="cp-links">
              {openLinksList.map((link) => (
                <div key={`${link.masterTicket}-${link.copierTicket}`} className="cp-link-row">
                  <div className="cp-link-row__main">
                    <span className="cp-link-row__sym">
                      <LuLink2 aria-hidden="true" />
                      <strong>{link.symbol}</strong>
                      <Badge tone={link.side === 'buy' ? 'good' : 'bad'}>
                        {String(link.side || '').toUpperCase()}
                      </Badge>
                      <span className="cp-num">{link.copierVolume} lots</span>
                    </span>
                    <span className="cp-link-row__meta cp-num">
                      Master #{link.masterTicket} → {link.copierAccountName} #{link.copierTicket}
                    </span>
                  </div>
                  <IconButton
                    label={`Unlink ticket #${link.copierTicket}`}
                    onClick={() => copier.removeLink(link.masterTicket, link.copierTicket)}
                  >
                    <LuTrash2 aria-hidden="true" />
                  </IconButton>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard
          title="Copy execution log"
          actions={copier.activity.length > 0 ? (
            <button type="button" className="cp-inline-action" onClick={copier.clearActivity}>
              Clear
            </button>
          ) : null}
        >
          {combinedActivity.length === 0 ? (
            <p className="cp-empty-sm">
              Every mirrored open, SL/TP sync, close, skip, or error from MT5 mobile, desktop, or Finhub Desk appears here.
            </p>
          ) : (
            <div className="cp-activity">
              {combinedActivity.slice(0, 15).map((item) => (
                <div key={item.id} className="cp-act-row">
                  <div className="cp-act-row__left">
                    <div className="cp-act-row__top">
                      <Badge
                        tone={item.status === 'copied' ? 'good' : item.status === 'skipped' ? 'warn' : 'bad'}
                      >
                        {item.status}
                      </Badge>
                      {item.source === 'mt5_external' ? (
                        <Badge tone="accent">MT5</Badge>
                      ) : null}
                      <strong className="cp-act-row__sym">{item.symbol}</strong>
                      <span className="cp-act-row__act">{item.action}</span>
                      {item.volume > 0 ? <span className="cp-act-row__vol cp-num">{item.volume} lots</span> : null}
                    </div>
                    <span className="cp-act-row__detail">
                      {item.copierAccountName} · {item.detail}
                    </span>
                  </div>
                  <span className="cp-act-row__time cp-num">{fmtRelTime(item.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      <p className="cp-security">
        <LuShieldCheck aria-hidden="true" />
        <span>
          Saved MT5 logins are encrypted with AES-256-GCM to power 24/7 phone &amp; multi-account mirroring and can be revoked anytime from Terminal Accounts.
        </span>
      </p>

      {routeModal.open ? (
        <RouteEditorModal
          open={routeModal.open}
          editingRoute={routeModal.route}
          terminalAccounts={term.terminalAccounts}
          existingRoutes={copier.routes}
          masterSession={term.session}
          masterAccountInfo={term.account}
          copierSessions={copier.copierSessions}
          onClose={() => setRouteModal({ open: false, route: null })}
          onSave={copier.saveRoute}
        />
      ) : null}

      <TerminalUnlockModal
        open={unlockTarget.open}
        onClose={() => setUnlockTarget({ open: false, role: 'copier', accountId: '' })}
        mode="unlock"
        initialAccountId={unlockTarget.accountId}
        activeSessionAccountId={unlockTarget.role === 'master' ? (term.session?.terminalAccountId || '') : ''}
        unlockedSessions={unlockTarget.role === 'master' ? term.unlockedSessions : {}}
        terminalAccounts={term.terminalAccounts}
        poolHealth={term.poolHealth}
        onAddAccount={term.addAccount}
        onRemoveAccount={term.removeAccount}
        onSwitchAccount={unlockTarget.role === 'master' ? term.switchAccount : null}
        onForgetCredentials={term.forgetCredentials}
        onUnlock={handleUnlockFromModal}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete copy route"
        message="Remove this copy route? Already-open positions on the copier account will remain untouched until you manage them manually."
        confirmLabel="Delete route"
        tone="danger"
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) copier.deleteRoute(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
