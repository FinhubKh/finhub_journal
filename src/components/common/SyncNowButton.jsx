import { useSyncNow } from '../../hooks/useSyncNow';
import { btnOutline } from '../../lib/ui';
import SyncLoadingModal from './SyncLoadingModal';

const STATUS_CLASS = {
  busy: 'text-violet-600 dark:text-violet-400',
  retry: 'text-amber-600 dark:text-amber-400',
  failed: 'text-rose-600 dark:text-rose-400',
  synced: 'text-zinc-500 dark:text-zinc-400',
  never: 'text-zinc-400',
  disconnected: 'text-zinc-400',
};

/**
 * Sync data for the selected account via investor-password bridge.
 * Shows a loading modal that can be dismissed while sync continues in the background.
 */
export default function SyncNowButton({ size = 'md', className = '', variant = 'default' }) {
  const {
    activeAccount, busy, modalOpen, loadingStatus, investorStatus,
    run: handleClick, background: handleBackground, title, summary,
  } = useSyncNow();

  const toolbar = variant === 'toolbar';
  const compact = size === 'sm' || toolbar;
  const btnClass = toolbar
    ? 'inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-semibold text-zinc-700 shadow-xs transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800'
    : compact
      ? 'inline-flex items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 active:scale-[0.98] disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-violet-600 dark:hover:bg-violet-950/40 dark:hover:text-violet-300'
      : btnOutline;

  const statusLine = summary ? (
    <span className={STATUS_CLASS[summary.tone]} title={summary.title || undefined}>{summary.text}</span>
  ) : null;
  const syncMetaShort = summary?.short ?? null;

  return (
    <>
      <div className={`inline-flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 ${className}`.trim()}>
        <button
          type="button"
          className={`${btnClass} ${!compact && !toolbar ? 'min-w-[7.5rem]' : ''}`.trim()}
          disabled={busy || loadingStatus}
          title={title}
          aria-busy={busy || loadingStatus}
          onClick={() => void handleClick()}
        >
          {toolbar ? (
            <>
              <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                {busy ? 'Syncing…' : 'Sync'}
              </span>
              {syncMetaShort && !busy ? (
                <span className="font-normal text-zinc-400 dark:text-zinc-500">{syncMetaShort}</span>
              ) : null}
            </>
          ) : (
            busy ? 'Syncing…' : 'Sync data'
          )}
        </button>
        {!toolbar && statusLine ? (
          <p className="max-w-[16rem] truncate text-[11px] leading-tight">{statusLine}</p>
        ) : null}
      </div>
      <SyncLoadingModal
        open={modalOpen}
        accountName={activeAccount?.name}
        stage={investorStatus?.sync_stage}
        platform={activeAccount?.platform}
        onBackground={handleBackground}
      />
    </>
  );
}
