import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { syncFootnote, syncProgressCopy, syncStageLabel } from '../../lib/syncNow';
import { btnGhost, card } from '../../lib/ui';

/**
 * Loading overlay shown while investor MetaTrader sync is in progress.
 * Opaque on purpose — no internal pipeline / terminal steps for end users.
 * Portaled to document.body so dashboard overflow/transform parents cannot clip it.
 */
export default function SyncLoadingModal({ open, accountName, stage, platform, onBackground, kind = 'sync' }) {
  const copy = syncProgressCopy(accountName, platform, kind);
  const status = syncStageLabel(stage, platform);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[2px]"
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-labelledby="sync-loading-title"
      aria-describedby="sync-loading-message"
    >
      <div className={`${card} w-full max-w-sm overflow-hidden shadow-2xl dark:bg-zinc-900`}>
        <div className="flex max-h-[min(85vh,32rem)] flex-col overflow-y-auto px-6 py-7">
          <h2
            id="sync-loading-title"
            className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
          >
            {copy.title}
          </h2>

          <div className="mt-5 flex items-center gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-4 dark:border-zinc-700 dark:bg-zinc-800/50">
            <span
              className="h-9 w-9 shrink-0 animate-spin rounded-full border-[3px] border-violet-200 border-t-violet-600 dark:border-emerald-900 dark:border-t-emerald-400"
              aria-hidden
            />
            <div className="min-w-0">
              <p
                id="sync-loading-message"
                className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400"
              >
                {copy.lead}
              </p>
              <p className="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{status}</p>
            </div>
          </div>

          <p className="mt-5 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            {syncFootnote(stage, platform)}
          </p>

          {typeof onBackground === 'function' ? (
            <button
              type="button"
              className={`${btnGhost} mt-4 w-full text-sm`}
              onClick={onBackground}
            >
              Continue in background
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
