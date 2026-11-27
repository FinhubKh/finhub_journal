import { useSiacSummary } from '../../hooks/useSiacSummary';
import { card } from '../../lib/ui';
import SiacChecklist, { SiacStatusPill } from '../settings/SiacChecklist';
import SiacLogo from '../common/SiacLogo';

/**
 * Compact SIAC eligibility card for Overview (Home) Summary.
 * - Single account: checklist + status
 * - Portfolio (`accounts`): per-account status list
 * Pass `fill` when placed in a split layout so the card matches the Equity column height.
 */
export default function SiacSummaryCard({
  account,
  accounts,
  onSelectAccount,
  onChanged,
  fill = false,
}) {
  const {
    isPortfolio, status, rules, awaitingMetrics, labels, refreshing, portfolioRows,
  } = useSiacSummary({ account, accounts, onChanged });

  return (
    <section
      aria-label="SIAC Eligibility"
      className={`${card} px-3 py-3 md:px-4 ${
        fill ? 'flex h-full flex-col' : 'shrink-0'
      }`}
    >
      <div className="mb-2.5 flex shrink-0 items-center gap-2.5">
        <SiacLogo size={28} />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            SIAC Eligibility
          </h2> 
        </div>
      </div>

      <div className={fill ? 'flex-1' : undefined}>
        {isPortfolio ? (
          portfolioRows.length === 0 ? (
            <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              Add a trading account to track Master / EA eligibility.
            </p>
          ) : refreshing ? (
            <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              Refreshing…
            </p>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800" role="list">
              {portfolioRows.map(({ account: row, status: rowStatus, track }) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50"
                    onClick={() => onSelectAccount?.(row.id)}
                  >
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: row.color || '#a1a1aa' }}
                          aria-hidden
                        />
                        <span className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                          {row.name}
                        </span>
                      </div>
                      <p className="mt-0.5 pl-4 text-xs text-zinc-500 dark:text-zinc-400">{track}</p>
                    </div>
                    <SiacStatusPill status={rowStatus} />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : status === 'unconfigured' ? (
          <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            Choose Master or EA to auto-check eligibility from this account&apos;s journal history.
          </p>
        ) : awaitingMetrics || refreshing ? (
          <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            Refreshing…
          </p>
        ) : (
          <SiacChecklist rules={rules} labels={labels} />
        )}
      </div>
    </section>
  );
}
