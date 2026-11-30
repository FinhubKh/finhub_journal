import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LuArrowLeft, LuX } from 'react-icons/lu';
import { useAdminAccountDetail, useAdminUserDetail } from '../../hooks/useAdminDetail';
import { useUserLimitsForm } from '../../hooks/useAdminLimits';
import { LIMITS_COPY, MAX_LIMIT, defaultLimitPlaceholder } from '../../lib/adminLimits';
import { DETAIL_COPY } from '../../lib/adminView';
import { SIAC_ENABLED } from '../../lib/siacView';
import {
  btnDanger, btnGhost, btnOutline, btnSm, card, emptyState, input, label, msgError, msgSuccess, tableTd, tableTh,
} from '../../lib/ui';

function DetailShell({ title, subtitle, onClose, children, footer }) {
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex justify-end bg-zinc-950/40 backdrop-blur-[1px]"
      role="presentation"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">{title}</h2>
            {subtitle ? <p className="mt-0.5 truncate text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            onClick={onClose}
            aria-label="Close"
          >
            <LuX className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <footer className="shrink-0 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
            {footer}
          </footer>
        ) : null}
      </aside>
    </div>,
    document.body,
  );
}

function StatGrid({ items }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className={`${card} p-3.5`}>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{item.label}</div>
          <div className="mt-1 text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{item.value}</div>
        </div>
      ))}
    </div>
  );
}

function Section({ title, children, action }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function UserLimitsSection({ userId, limitRow, defaultLimits, onSaveLimits }) {
  const {
    form, setField, busy, msg, hasOverride, handleSave, resetToDefault,
  } = useUserLimitsForm({ userId, limitRow, onSaveLimits });

  if (!onSaveLimits) return null;

  return (
    <Section title="Limits">
      <form className={`${card} space-y-4 p-4`} onSubmit={handleSave}>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {LIMITS_COPY.userHint}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="user-limit-accounts">
              Trading accounts <span className="font-normal text-zinc-400">({limitRow?.account_count ?? 0} used)</span>
            </label>
            <input
              id="user-limit-accounts"
              className={input}
              type="number"
              min={0}
              max={MAX_LIMIT}
              step={1}
              placeholder={defaultLimitPlaceholder(defaultLimits, 'maxTradingAccounts')}
              value={form.maxTradingAccounts}
              onChange={(e) => setField('maxTradingAccounts', e.target.value)}
            />
          </div>
          <div>
            <label className={label} htmlFor="user-limit-backtests">
              Backtesting strategies <span className="font-normal text-zinc-400">({limitRow?.backtest_count ?? 0} used)</span>
            </label>
            <input
              id="user-limit-backtests"
              className={input}
              type="number"
              min={0}
              max={MAX_LIMIT}
              step={1}
              placeholder={defaultLimitPlaceholder(defaultLimits, 'maxBacktests')}
              value={form.maxBacktests}
              onChange={(e) => setField('maxBacktests', e.target.value)}
            />
          </div>
        </div>
        {msg ? <p className={msg.type === 'error' ? msgError : msgSuccess}>{msg.text}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          {hasOverride ? (
            <button
              className={btnGhost}
              type="button"
              disabled={busy}
              onClick={() => void resetToDefault()}
            >
              Reset to default
            </button>
          ) : null}
          <button className={btnSm} type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save limits'}
          </button>
        </div>
      </form>
    </Section>
  );
}

export function AdminUserDetailDrawer({
  userId,
  onClose,
  onOpenAccount,
  onDeleteUser,
  busyId,
  limitRow,
  defaultLimits,
  onSaveLimits,
}) {
  const { loading, error, view } = useAdminUserDetail(userId);
  const { profile } = view;

  return (
    <DetailShell
      title={view.title}
      subtitle={view.subtitle}
      onClose={onClose}
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <button className={btnGhost} type="button" onClick={onClose}>Close</button>
          {profile ? (
            <button
              className={btnDanger}
              type="button"
              disabled={busyId === profile.id}
              onClick={() => onDeleteUser?.(profile)}
            >
              Delete user
            </button>
          ) : null}
        </div>
      )}
    >
      {loading ? <div className={emptyState}>{DETAIL_COPY.loadingUser}</div> : null}
      {error ? <p className={msgError}>{error}</p> : null}

      {!loading && profile ? (
        <div className="space-y-6">
          <StatGrid items={view.stats} />

          <UserLimitsSection
            userId={profile.id}
            limitRow={limitRow}
            defaultLimits={defaultLimits}
            onSaveLimits={onSaveLimits}
          />

          <Section title={`Accounts (${view.accounts.length})`}>
            {view.accounts.length === 0 ? (
              <p className="text-sm text-zinc-500">{DETAIL_COPY.noAccounts}</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-[640px] border-collapse text-left">
                  <thead>
                    <tr>
                      <th className={tableTh}>Account</th>
                      {SIAC_ENABLED ? <th className={tableTh}>SIAC</th> : null}
                      <th className={tableTh}>Trades</th>
                      <th className={tableTh}>PnL</th>
                      <th className={`${tableTh} text-right`}> </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {view.accounts.map((account) => (
                      <tr key={account.id}>
                        <td className={tableTd}>
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">{account.name}</div>
                          <div className="text-xs text-zinc-500">{account.meta}</div>
                        </td>
                        {SIAC_ENABLED ? <td className={tableTd}>{account.siac}</td> : null}
                        <td className={tableTd}>{account.trades}</td>
                        <td className={tableTd}>{account.pnl}</td>
                        <td className={`${tableTd} text-right`}>
                          <button
                            type="button"
                            className={btnOutline}
                            onClick={() => onOpenAccount?.(account.id)}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section title={`Teams (${view.teams.length})`}>
            {view.teams.length === 0 ? (
              <p className="text-sm text-zinc-500">{DETAIL_COPY.noTeams}</p>
            ) : (
              <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {view.teams.map((team) => (
                  <li key={team.id} className="flex items-center justify-between gap-3 px-3.5 py-3 text-sm">
                    <div>
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{team.name}</div>
                      <div className="text-xs text-zinc-500">{team.meta}</div>
                    </div>
                    <div className="text-xs text-zinc-500">{team.joined}</div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      ) : null}
    </DetailShell>
  );
}

export function AdminAccountDetailDrawer({
  accountId,
  onClose,
  onBackToUser,
  onDeleteAccount,
  busyId,
}) {
  const { loading, error, view } = useAdminAccountDetail(accountId);
  const { account, owner } = view;

  return (
    <DetailShell
      title={view.title}
      subtitle={view.subtitle}
      onClose={onClose}
      footer={(
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            {owner?.id && onBackToUser ? (
              <button className={btnGhost} type="button" onClick={() => onBackToUser(owner.id)}>
                <LuArrowLeft className="h-4 w-4" />
                Owner
              </button>
            ) : (
              <button className={btnGhost} type="button" onClick={onClose}>Close</button>
            )}
          </div>
          {account ? (
            <button
              className={btnDanger}
              type="button"
              disabled={busyId === account.id}
              onClick={() => onDeleteAccount?.(account)}
            >
              Delete account
            </button>
          ) : null}
        </div>
      )}
    >
      {loading ? <div className={emptyState}>{DETAIL_COPY.loadingAccount}</div> : null}
      {error ? <p className={msgError}>{error}</p> : null}

      {!loading && account ? (
        <div className="space-y-6">
          <StatGrid items={view.info} />

          <Section title="Performance">
            <StatGrid items={view.performance} />
          </Section>

          {SIAC_ENABLED ? (
            <Section title="SIAC eligibility">
              <StatGrid items={view.siac} />
            </Section>
          ) : null}

          <Section title={`All trades (${view.trades.length})`}>
            {view.trades.length === 0 ? (
              <p className="text-sm text-zinc-500">{DETAIL_COPY.noTrades}</p>
            ) : (
              <div className="max-h-[28rem] overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-[720px] border-collapse text-left">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th className={tableTh}>Date</th>
                      <th className={tableTh}>Symbol</th>
                      <th className={tableTh}>Side</th>
                      <th className={tableTh}>Result</th>
                      <th className={tableTh}>PnL</th>
                      <th className={tableTh}>R</th>
                      <th className={tableTh}>Ticket</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {view.trades.map((trade) => (
                      <tr key={trade.id}>
                        <td className={tableTd}>{trade.date}</td>
                        <td className={tableTd}>{trade.symbol}</td>
                        <td className={tableTd}>{trade.side}</td>
                        <td className={tableTd}>{trade.result}</td>
                        <td className={tableTd}>{trade.pnl}</td>
                        <td className={tableTd}>{trade.r}</td>
                        <td className={tableTd}>{trade.ticket}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      ) : null}
    </DetailShell>
  );
}
