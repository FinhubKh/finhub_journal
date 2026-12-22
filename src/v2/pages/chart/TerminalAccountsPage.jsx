import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuArrowRight,
  LuChartCandlestick,
  LuCheck,
  LuLock,
  LuPlug,
  LuPlus,
  LuRefreshCw,
  LuShieldCheck,
  LuTrash2,
  LuWallet,
} from 'react-icons/lu';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Skeleton from '../../ui/Skeleton';
import TerminalUnlockModal from './TerminalUnlockModal';
import useTradingTerminal from './useTradingTerminal';
import './chart.css';
import './terminalAccounts.css';

function fmtMoney(val, currencyPrefix = '$') {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `${currencyPrefix}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtSignedMoney(val, currencyPrefix = '$') {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : '-'}${currencyPrefix}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function TerminalAccountsPage() {
  const navigate = useNavigate();
  const term = useTradingTerminal({ symbolId: '' });
  const [modal, setModal] = useState({ open: false, mode: 'unlock', accountId: '' });
  const [removeTarget, setRemoveTarget] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const acctCurrency = term.account?.currency || 'USD';
  const currencyPrefix = acctCurrency === 'USD' ? '$' : `${acctCurrency} `;
  const floatingProfit = Number(term.account?.profit || 0);

  function openModal(mode = 'unlock', accountId = '') {
    void term.refreshHealth();
    setModal({ open: true, mode, accountId });
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([term.refreshTerminalAccounts(), term.refreshHealth()]);
    } finally {
      setRefreshing(false);
    }
  }

  const count = term.terminalAccounts.length;
  const poolOk = term.poolHealth?.ok === true;
  const poolOffline = term.poolHealth && term.poolHealth.ok === false;

  return (
    <div className="ta-page">
      <header className="ta-head">
        <div className="ta-head__left">
          <p className="ta-head__sub">
            {count > 0
              ? `${count} MT5 trade ${count === 1 ? 'account' : 'accounts'} · Separate from Journal accounts`
              : 'Standalone MT5 accounts for direct trade execution on the chart.'}
          </p>
          {poolOk ? (
            <span className="ta-pool-pill ta-pool-pill--ok">
              {term.poolHealth.available_slots}/{term.poolHealth.max_slots} bridge slots free
            </span>
          ) : poolOffline ? (
            <span className="ta-pool-pill ta-pool-pill--bad">Trade bridge offline</span>
          ) : null}
        </div>
        <div className="ta-head__actions">
          <IconButton
            label="Refresh trade accounts"
            disabled={refreshing}
            onClick={handleRefresh}
          >
            <LuRefreshCw className={refreshing ? 'ta-spin' : ''} aria-hidden="true" />
          </IconButton>
          <Button variant="ghost" onClick={() => navigate(`${V2_DASHBOARD}/chart`)}>
            <LuChartCandlestick aria-hidden="true" />
            Open Terminal
          </Button>
          <Button variant="primary" onClick={() => openModal('add')}>
            <LuPlus aria-hidden="true" />
            Add MT5 Account
          </Button>
        </div>
      </header>

      {term.accountsLoading && count === 0 ? (
        <div className="v2-glass ta-card" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading MT5 trade accounts…</span>
          <div className="ta-skel">
            {[0, 1, 2].map((i) => <Skeleton key={i} height={60} />)}
          </div>
        </div>
      ) : count === 0 ? (
        <GlassCard className="ta-empty">
          <span className="ta-empty__icon">
            <LuWallet aria-hidden="true" />
          </span>
          <h2 className="ta-empty__title">No MT5 trade accounts yet</h2>
          <p className="ta-empty__copy">
            Save your MT5 master trading accounts here to switch and trade directly from the Trade Terminal.
            Master passwords are never stored — they live only in session memory until you lock.
          </p>
          <Button variant="primary" onClick={() => openModal('add')}>
            <LuPlus aria-hidden="true" />
            Add first MT5 account
          </Button>
        </GlassCard>
      ) : (
        <section className="v2-glass ta-card" aria-label="Saved MT5 trade accounts">
          <div className="ta-list">
            {term.terminalAccounts.map((acc) => {
              const isCurrent = term.connected && term.session?.terminalAccountId === acc.id;
              const unlockedEntry = term.unlockedSessions?.[acc.id] || null;
              const isUnlocked = Boolean(unlockedEntry?.token);
              const logo = resolveBrokerLogo(acc.broker, acc.server);
              const badgeMode = isCurrent && term.account?.trade_mode && term.account.trade_mode !== 'unknown'
                ? String(term.account.trade_mode).toLowerCase()
                : String(acc.account_type || 'live').toLowerCase();

              return (
                <div key={acc.id} className={`ta-row${isCurrent ? ' is-current' : ''}`}>
                  <div className="ta-row__main">
                    <span className="kc-broker-ava ta-ava">
                      <img src={logo} alt="" />
                    </span>
                    <div className="ta-row__info">
                      <div className="ta-row__top">
                        <strong className="ta-row__name">{acc.label}</strong>
                        <span className={`kc-mode-pill ${badgeMode === 'demo' ? 'kc-mode-pill--demo' : 'kc-mode-pill--live'}`}>
                          {badgeMode.toUpperCase()}
                        </span>
                        {isCurrent ? (
                          <span className="ta-status-pill ta-status-pill--live">
                            <LuCheck aria-hidden="true" />
                            Active
                          </span>
                        ) : isUnlocked ? (
                          <span className="ta-status-pill ta-status-pill--live">
                            <LuCheck aria-hidden="true" />
                            Live · Instant switch
                          </span>
                        ) : acc.has_saved_credentials ? (
                          <span className="ta-status-pill">Saved</span>
                        ) : null}
                      </div>
                      <div className="ta-row__sub mono">
                        <span>{acc.login}</span>
                        <span className="ta-dot" aria-hidden="true">·</span>
                        <span>{acc.server}</span>
                        {acc.broker ? (
                          <>
                            <span className="ta-dot" aria-hidden="true">·</span>
                            <span className="ta-row__broker">{acc.broker}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {isCurrent ? (
                    <div className="ta-live__stats" aria-label="Live account telemetry">
                      <div className="ta-stat">
                        <span>Balance</span>
                        <strong className="mono">{fmtMoney(term.account?.balance, currencyPrefix)}</strong>
                      </div>
                      <div className="ta-stat">
                        <span>Equity</span>
                        <strong className="mono">{fmtMoney(term.account?.equity, currencyPrefix)}</strong>
                      </div>
                      <div className="ta-stat">
                        <span>Floating P&amp;L</span>
                        <strong className={`mono ${floatingProfit > 0 ? 'is-good' : floatingProfit < 0 ? 'is-bad' : ''}`}>
                          {term.account ? fmtSignedMoney(floatingProfit, currencyPrefix) : '—'}
                        </strong>
                      </div>
                      <div className="ta-stat">
                        <span>Positions</span>
                        <strong className="mono">{term.positions.length}</strong>
                      </div>
                    </div>
                  ) : null}

                  <div className="ta-row__actions">
                    {isCurrent ? (
                      <>
                        <Button variant="primary" onClick={() => navigate(`${V2_DASHBOARD}/chart`)}>
                          Trade now
                          <LuArrowRight aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" onClick={() => void term.lockAccount(acc.id)}>
                          <LuLock aria-hidden="true" />
                          Lock
                        </Button>
                      </>
                    ) : isUnlocked ? (
                      <>
                        <Button
                          variant="primary"
                          onClick={() => {
                            term.switchAccount(acc.id);
                            navigate(`${V2_DASHBOARD}/chart`);
                          }}
                        >
                          Switch &amp; Trade
                          <LuArrowRight aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" onClick={() => void term.lockAccount(acc.id)}>
                          <LuLock aria-hidden="true" />
                          Lock
                        </Button>
                      </>
                    ) : (
                      <Button variant="ghost" onClick={() => openModal('unlock', acc.id)}>
                        <LuPlug aria-hidden="true" />
                        {acc.has_saved_credentials ? '1-Click Reconnect' : 'Connect'}
                      </Button>
                    )}
                    <IconButton
                      label={`Remove ${acc.label}`}
                      className="ta-danger"
                      onClick={() => setRemoveTarget(acc)}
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

      <p className="ta-security-note">
        <LuShieldCheck aria-hidden="true" />
        <span>
          Multiple unlocked accounts stay live simultaneously for instant switching. Optional saved logins are AES-256 encrypted server-side and never readable by the browser.
        </span>
      </p>

      <TerminalUnlockModal
        open={modal.open}
        mode={modal.mode}
        initialAccountId={modal.accountId}
        activeSessionAccountId={term.session?.terminalAccountId || ''}
        unlockedSessions={term.unlockedSessions}
        terminalAccounts={term.terminalAccounts}
        poolHealth={term.poolHealth}
        onClose={() => setModal((cur) => ({ ...cur, open: false }))}
        onSwitchAccount={term.switchAccount}
        onForgetCredentials={term.forgetCredentials}
        onAddAccount={term.addAccount}
        onRemoveAccount={term.removeAccount}
        onUnlock={async (args) => {
          await term.unlock(args);
          navigate(`${V2_DASHBOARD}/chart`);
        }}
      />

      <ConfirmModal
        open={Boolean(removeTarget)}
        title={removeTarget ? `Remove "${removeTarget.label}"?` : ''}
        message={removeTarget
          ? `Remove MT5 Trade Account ${removeTarget.login} (${removeTarget.server}) from your Trade Terminal list? Your broker account and Journal history will not be affected.`
          : ''}
        confirmLabel="Remove account"
        busyLabel="Removing…"
        tone="danger"
        onClose={() => setRemoveTarget(null)}
        onConfirm={async () => {
          const target = removeTarget;
          if (!target) return;
          await term.removeAccount(target.id);
          setRemoveTarget(null);
        }}
      />
    </div>
  );
}
