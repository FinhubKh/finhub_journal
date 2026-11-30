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

/** One-line progress text for a stage, e.g. "Fetching history…". */
export function syncStageLabel(stage, platform) {
  const short = platformShort(platform);
  const { name, queueAhead } = parseSyncStage(stage);
  if (name === 'queued') {
    if (queueAhead === 0) return 'Next in line for a free terminal…';
    if (queueAhead != null) return `Waiting for a free terminal — about ${queueAhead} ahead`;
    return 'Waiting for a free terminal…';
  }
  if (name === 'fetching_history') return 'Fetching history…';
  if (name === 'saving_trades') return 'Saving trades…';
  if (name === 'connecting') return `Connecting to ${short}…`;
  return `Syncing ${short}…`;
}

function stepStatus(stepIndex, currentIndex) {
  if (currentIndex === -1) return stepIndex === 0 ? 'active' : 'pending';
  if (stepIndex < currentIndex) return 'done';
  if (stepIndex === currentIndex) return 'active';
  return 'pending';
}

/** The four progress steps with a status each: 'done' | 'active' | 'pending'. */
export function syncSteps(stage, platform) {
  const short = platformShort(platform);
  const { name, queueAhead } = parseSyncStage(stage);
  let queueLabel = 'Waiting for free terminal';
  if (queueAhead === 0) queueLabel = 'Waiting for free terminal (next up)';
  else if (queueAhead != null) queueLabel = `Waiting for free terminal (${queueAhead} ahead)`;
  const steps = [
    { stage: 'queued', label: queueLabel },
    { stage: 'connecting', label: `Connecting to ${short}` },
    { stage: 'fetching_history', label: 'Fetching trade history' },
    { stage: 'saving_trades', label: 'Saving trades' },
  ];
  const current = name ? steps.findIndex((s) => s.stage === name) : -1;
  return steps.map((s, i) => ({ ...s, status: stepStatus(i, current) }));
}

/** The note under the steps. */
export function syncFootnote(stage, platform) {
  if (parseSyncStage(stage).name === 'queued') return 'You can leave — sync continues in the background';
  return platformShort(platform) === 'MT4' ? 'MT4 can take up to a few minutes' : 'Usually finishes in under a minute';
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
        : `Checking investor login with the cloud bridge.`,
    };
  }
  return {
    title: `Syncing ${platformShort(platform)} trades`,
    lead: accountName ? `“${accountName}”` : `Pulling closed trades from ${platformLabel(platform)}.`,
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
      return { tone: 'retry', text: 'Sync server hiccup — retrying automatically', title: error, short: 'Retrying' };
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
