import { useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useTradeModal } from '../../context/TradeModalContext';
import { TRADE_PAGE_SIZE } from '../../api';
import { fmtDateShort, capitalize, fmtPnlStrict, fmtLot, fmtTradeR, tradeRValue, fmtBalance, fmtPrice, fmtDateTimeShort } from '../../lib/format';
import { tradePnlDenomination, platformShort } from '../../lib/accounts';
import {
  btnGhost, btnDanger, btnSm, btnPrimary, cardTitle, emptyState, tradeResultBadge,
} from '../../lib/ui';
import CustomDropdown from '../common/CustomDropdown';
import SyncNowButton from '../common/SyncNowButton';
import AccountViewDropdown from '../layout/AccountViewDropdown';
import ManualTradeModal from '../modals/ManualTradeModal';
import { useTradeLog } from '../../hooks/useTradeLog';

const PAGE_SIZE = TRADE_PAGE_SIZE;

const filterControl =
  'h-9 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 text-xs font-medium text-zinc-900 dark:text-zinc-100 outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:cursor-not-allowed disabled:opacity-50';

const th =
  'sticky top-0 z-10 whitespace-nowrap bg-zinc-50 dark:bg-zinc-900 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 shadow-[inset_0_-1px_0_0_rgb(228_228_231)] dark:shadow-[inset_0_-1px_0_0_rgb(39_39_42)]';
const td = 'whitespace-nowrap px-4 py-3.5 text-sm text-zinc-700 dark:text-zinc-300';
const tdNum = `${td} text-right font-medium tabular-nums`;

function FilterField({ label, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{label}</span>
      {children}
    </div>
  );
}

export default function TradeList() {
  const { viewMode, activeAccount, resolveTradeAccount, journalStats } = useAppData();
  const { open } = useTradeModal();
  const [manualOpen, setManualOpen] = useState(false);
  const {
    filters,
    setFilter,
    clearFilters,
    hasFilters,
    isCashFilter,
    accountValue: accountSwitchValue,
    accountOptions: accountSwitchOptions,
    setAccount: handleAccountSwitch,
    page: pageSafe,
    totalPages,
    pageStart,
    goToPage,
    total,
    listLoading,
    rows: visibleRows,
    noun: rowNoun,
    unannotatedCount,
    unfilteredTotal,
    removeTrade,
  } = useTradeLog();
  const rowNouns = `${rowNoun}s`;

  function confirmDelete(id, e) {
    e.stopPropagation();
    removeTrade(id);
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-white">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3.5 md:px-6 dark:border-zinc-800">
        <div>
          <h3 className={`${cardTitle} flex items-center gap-2`}>
            Trade History
            {unannotatedCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                {unannotatedCount} need review
              </span>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            {viewMode === 'portfolio'
              ? 'All accounts'
              : activeAccount?.name || 'Account'}
            {journalStats?.balance != null ? ` · Balance ${fmtBalance(journalStats.balance, activeAccount?.pnl_denomination)}` : ''}
            {' · '}
            {total} {total === 1 ? rowNoun : rowNouns}
            {hasFilters && !isCashFilter && unfilteredTotal > 0 ? ` · filtered from ${unfilteredTotal}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AccountViewDropdown variant="header" />
          <SyncNowButton size="sm" />
          <button className={btnPrimary} type="button" onClick={() => setManualOpen(true)}>
            Log trade
          </button>
        </div>
      </div>

      <div className="relative z-20 shrink-0 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900/90 px-4 py-3 md:px-5">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          <FilterField label="Result">
            <CustomDropdown
              className="w-full"
              menuClassName="w-full"
              buttonClassName={`${filterControl} inline-flex items-center justify-between gap-2 text-left hover:border-violet-300`}
              value={filters.result}
              onChange={(v) => setFilter('result', v)}
              options={[
                { value: '', label: 'All results' },
                { value: 'win', label: 'Win' },
                { value: 'loss', label: 'Loss' },
                { value: 'be', label: 'BE' },
                { value: 'deposit', label: 'Deposit' },
                { value: 'withdrawal', label: 'Withdrawal' },
              ]}
            />
          </FilterField>
          <FilterField label="Session">
            <CustomDropdown
              className="w-full"
              menuClassName="w-full"
              buttonClassName={`${filterControl} inline-flex items-center justify-between gap-2 text-left hover:border-violet-300`}
              value={isCashFilter ? '' : filters.session}
              onChange={(v) => setFilter('session', v)}
              disabled={isCashFilter}
              options={[
                { value: '', label: 'All sessions' },
                { value: 'asian', label: 'Asian' },
                { value: 'london', label: 'London' },
                { value: 'ny', label: 'New York' },
              ]}
            />
          </FilterField>
          <FilterField label="Account">
            <CustomDropdown
              className="w-full"
              menuClassName="w-full"
              buttonClassName={`${filterControl} inline-flex items-center justify-between gap-2 text-left hover:border-violet-300`}
              value={accountSwitchValue}
              onChange={handleAccountSwitch}
              options={accountSwitchOptions}
            />
          </FilterField>
          <FilterField label="From">
            <input
              className={filterControl}
              type="date"
              value={filters.from}
              onChange={(e) => setFilter('from', e.target.value)}
            />
          </FilterField>
          <FilterField label="To">
            <input
              className={filterControl}
              type="date"
              value={filters.to}
              onChange={(e) => setFilter('to', e.target.value)}
            />
          </FilterField>
          <div className="col-span-2 flex items-end sm:col-span-1 xl:col-span-1">
            <button
              className={`${btnGhost} h-9 w-full disabled:opacity-45`}
              type="button"
              onClick={clearFilters}
              disabled={!hasFilters}
            >
              Clear filters
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {listLoading && total === 0 && visibleRows.length === 0 ? (
          <div className={`${emptyState} min-h-0 flex-1`}>Loading trades…</div>
        ) : total === 0 && visibleRows.length === 0 ? (
          <div className={`${emptyState} min-h-0 flex-1`}>
            {hasFilters || unfilteredTotal > 0
              ? `No ${rowNouns} match your filters.`
              : `No trades yet. Log a manual trade or sync from ${platformShort(activeAccount?.platform)}.`}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[1280px] border-collapse">
              <thead>
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Symbol</th>
                  <th className={th}>Side</th>
                  <th className={`${th} text-right`}>Lot</th>
                  <th className={`${th} text-right`}>Open</th>
                  <th className={`${th} text-right`}>Close</th>
                  <th className={th}>Opened</th>
                  <th className={th}>Closed</th>
                  <th className={th}>Account</th>
                  <th className={th}>Result</th>
                  <th className={`${th} text-right`}>R</th>
                  <th className={`${th} text-right`}>PnL</th>
                  <th className={th}>Session</th>
                  <th className={`${th} min-w-[180px]`}>Notes</th>
                  <th className={`${th} w-16 text-right`} aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {visibleRows.map((t) => {
                  const isCashflow = Boolean(t.isCashflow);
                  const isApi = t.source === 'api' || t.source === 'investor_bridge';
                  const r = isCashflow ? null : tradeRValue(t, journalStats?.avgLoss);
                  const rDisplay = isCashflow ? '—' : fmtTradeR(t, journalStats?.avgLoss);
                  const denom = tradePnlDenomination(t, resolveTradeAccount);
                  const pnlDisplay = fmtPnlStrict(t.pnl_usd, denom);
                  const accountName = resolveTradeAccount(t)?.name || t.account || '—';
                  const isWin = t.result === 'win';
                  const isLoss = t.result === 'loss';
                  const pnlTone = (t.pnl_usd || 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400';
                  const rTone = (r || 0) > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : (r || 0) < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400';
                  const resultLabel = t.result === 'win' || t.result === 'loss' || t.result === 'be'
                    ? t.result
                    : capitalize(t.result);
                  const rowClass = isCashflow
                    ? 'bg-zinc-50/80 dark:bg-zinc-900/50'
                    : isWin
                      ? 'cursor-pointer bg-emerald-50/90 transition hover:bg-emerald-100/90 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55'
                      : isLoss
                        ? 'cursor-pointer bg-rose-50/40 transition hover:bg-rose-50/80 dark:bg-rose-950/15 dark:hover:bg-rose-950/30'
                        : 'cursor-pointer transition hover:bg-zinc-50 dark:hover:bg-zinc-900/50';

                  return (
                    <tr
                      key={t.id}
                      className={rowClass}
                      onClick={isCashflow ? undefined : () => open(t)}
                    >
                      <td className={`${td} font-medium text-zinc-900`}>{fmtDateShort(t.date)}</td>
                      <td className={`${td} font-semibold text-zinc-900`}>{t.symbol || '—'}</td>
                      <td className={td}>
                        {t.direction ? (
                          <span className="uppercase text-xs font-semibold text-zinc-500">{t.direction}</span>
                        ) : '—'}
                      </td>
                      <td className={tdNum}>{fmtLot(t.lot_size)}</td>
                      <td className={tdNum}>{isCashflow ? '—' : fmtPrice(t.entry_price)}</td>
                      <td className={tdNum}>{isCashflow ? '—' : fmtPrice(t.exit_price)}</td>
                      <td className={`${td} tabular-nums text-zinc-500`}>{isCashflow ? '—' : fmtDateTimeShort(t.open_time)}</td>
                      <td className={`${td} tabular-nums text-zinc-500`}>{isCashflow ? '—' : fmtDateTimeShort(t.close_time)}</td>
                      <td className={td}>
                        <span className="max-w-[140px] truncate block text-zinc-600">{accountName}</span>
                      </td>
                      <td className={td}>
                        <span className={tradeResultBadge(t.result)}>{resultLabel}</span>
                      </td>
                      <td className={`${tdNum} ${rTone}`}>{rDisplay}</td>
                      <td className={`${tdNum} ${pnlTone}`}>{pnlDisplay}</td>
                      <td className={td}>{t.session ? capitalize(t.session) : '—'}</td>
                      <td className="px-4 py-3.5 text-sm text-zinc-500">
                        <span className="line-clamp-2 max-w-[220px]">{t.notes || '—'}</span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {!isApi && !isCashflow && (
                          <button
                            className={btnDanger}
                            type="button"
                            onClick={(e) => confirmDelete(t.id, e)}
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {total > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/90 px-4 py-3 md:px-5">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {total > PAGE_SIZE
                ? `Showing ${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, total)} of ${total}`
                : `${total} ${total === 1 ? rowNoun : rowNouns}`}
            </span>
            {total > PAGE_SIZE && (
              <div className="flex items-center gap-2">
                <button
                  className={btnSm}
                  type="button"
                  disabled={pageSafe <= 1}
                  onClick={() => goToPage(pageSafe - 1)}
                >
                  Previous
                </button>
                <span className="min-w-[88px] text-center text-xs font-medium text-zinc-600">
                  Page {pageSafe} / {totalPages}
                </span>
                <button
                  className={btnSm}
                  type="button"
                  disabled={pageSafe >= totalPages}
                  onClick={() => goToPage(pageSafe + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <ManualTradeModal isOpen={manualOpen} onClose={() => setManualOpen(false)} />
    </div>
  );
}
