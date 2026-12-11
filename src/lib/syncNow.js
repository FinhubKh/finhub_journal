import { platformLabel, platformShort } from './accounts.js';
import { AUTO_SYNC_HINT, formatSyncAgo, formatSyncExact, isAutoRetryError } from './syncStatus.js';

/** The error runInvestorSyncAndWait throws when its wait is aborted. */
export const SYNC_DISMISSED = 'Sync wait dismissed';

export const SYNC_COPY = Object.freeze({
  switchAccount: 'Switch to a single account to sync MetaTrader data.',
  checking: 'Checking sync status…',
  statusLoadFailed: 'Could not load sync status — check your connection and try again.',
  success: 'Trades updated',
  background: 'Sync continues in the background',
  failedTitle: 'Sync failed',
  failedFallback: 'Sync did not finish.',
  errorFallback: 'Could not sync. Check bridge and investor credentials.',
});

export function connectInvestorMessage(accountName) {
  return `Connect investor password for "${accountName}" in Accounts first.`;
}

/** Parse bridge sync_stage values like `queued:3` or `connecting`. */
export function parseSyncStage(stage) {
  if (!stage || typeof stage !== 'string') {
    return { name: null, queueAhead: null };
  }
  if (stage === 'queued' || stage.startsWith('queued:')) {
    const raw = stage.includes(':') ? Number(stage.split(':')[1]) : null;
    const queueAhead = Number.isFinite(raw) ? raw : null;
    return { name: 'queued', queueAhead };
  }
  return { name: stage, queueAhead: null };
}

/**
 * One-line progress text for the toolbar / modal.
 * Kept opaque on purpose — never mention terminals, queues, or bridge internals.
 */
export function syncStageLabel(stage, platform) {
  const short = platformShort(platform);
  const { name } = parseSyncStage(stage);
  if (name === 'queued') return 'Starting sync…';
  if (name === 'connecting' || name === 'fetching_history' || name === 'saving_trades') {
    return `Updating ${short} trades…`;
  }
  return `Syncing ${short}…`;
}

/** @deprecated Steps are no longer shown in the UI; kept for any leftover imports. */
export function syncSteps(stage, platform) {
  return [{ stage: 'sync', label: syncStageLabel(stage, platform), status: 'active' }];
}

/** The note under the progress status. */
export function syncFootnote(stage, platform) {
  if (parseSyncStage(stage).name === 'queued') return 'You can leave — sync continues in the background';
  return platformShort(platform) === 'MT4' ? 'This can take up to a few minutes' : 'Usually takes 10–20 seconds';
}

/**
 * When "Sync now" opens its progress dialog. A normal sync finishes in seconds, so the button's
 * spinner is enough; the dialog opens only if it runs long, or at once for an account's first
 * sync (a full history download).
 */
export const SYNC_MODAL_DELAY_MS = 15000;

export function syncModalDelayMs(status) {
  return status?.last_synced_at ? SYNC_MODAL_DELAY_MS : 0;
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Toast after a successful sync, from investor_credentials.last_sync_summary ({ new, updated }).
 * Without a summary (older bridge) it falls back to the generic SYNC_COPY.success.
 */
export function syncResultMessage(summary) {
  const added = Number(summary?.new);
  const changed = Number(summary?.updated);
  if (!summary || !Number.isFinite(added) || !Number.isFinite(changed)) return SYNC_COPY.success;
  if (added > 0 && changed > 0) {
    return `${plural(added, 'new trade', 'new trades')} · ${plural(changed, 'trade', 'trades')} updated`;
  }
  if (added > 0) return `${plural(added, 'new trade', 'new trades')} added`;
  if (changed > 0) return `${plural(changed, 'trade', 'trades')} updated`;
  return 'Already up to date';
}

/**
 * Heading and lead of the progress dialog.
 * `kind`: 'sync' (pull trades) | 'verify' (Connect / investor login check).
 */
export function syncProgressCopy(accountName, platform, kind = 'sync') {
  if (kind === 'verify') {
    return {
      title: `Connecting ${platformShort(platform)}`,
      lead: accountName
        ? `“${accountName}”`
        : `Verifying your investor login.`,
    };
  }
  return {
    title: `Syncing ${platformShort(platform)} trades`,
    lead: accountName ? `“${accountName}”` : `Updating closed trades from ${platformLabel(platform)}.`,
  };
}

/** Tooltip of the sync button. */
export function syncButtonTitle({ singleAccount, loadingStatus, hasInvestor, busy, platform }) {
  const short = platformShort(platform);
  if (!singleAccount) return 'Switch to a single account to sync';
  if (!loadingStatus && !hasInvestor) return 'Connect investor password in Accounts to sync';
  if (loadingStatus) return 'Loading sync status…';
  if (busy) return `Waiting for ${short} sync to finish…`;
  return `Sync ${short} trades for this account`;
}

/**
 * Status next to the sync button, or null. tone: 'busy' | 'retry' | 'failed' | 'synced' |
 * 'never' | 'disconnected'. `short` is the toolbar's compact form (null when it has none);
 * `title` is a tooltip (null when none).
 */
export function syncStatusSummary({ singleAccount, hasInvestor, loadingStatus, busy, status, platform, now = Date.now() }) {
  if (singleAccount && hasInvestor) {
    const error = status?.last_sync_error;
    if (busy) {
      const label = syncStageLabel(status?.sync_stage, platform);
      return { tone: 'busy', text: label, title: null, short: label };
    }
    if (error && isAutoRetryError(error)) {
      return { tone: 'retry', text: 'Temporary sync issue — retrying automatically', title: error, short: 'Retrying' };
    }
    if (error) {
      return { tone: 'failed', text: `Last failed: ${error}`, title: error, short: 'Failed' };
    }
    if (status?.last_synced_at) {
      const when = formatSyncAgo(status.last_synced_at, now);
      return {
        tone: 'synced',
        text: `Synced ${when} · ${AUTO_SYNC_HINT}`,
        title: formatSyncExact(status.last_synced_at),
        short: when,
      };
    }
    return { tone: 'never', text: 'Not synced yet', title: null, short: 'Never' };
  }
  if (singleAccount && !loadingStatus && !hasInvestor) {
    return { tone: 'disconnected', text: 'Investor sync not connected', title: null, short: null };
  }
  return null;
}
