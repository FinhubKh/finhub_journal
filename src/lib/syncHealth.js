import { isAutoRetryError } from './syncStatus.js';

/** Auto-sync runs every three hours; two missed windows are worth surfacing. */
export const SYNC_STALE_AFTER_MS = 6 * 60 * 60 * 1000;

export const SYNC_HEALTH_STATES = Object.freeze({
  healthy: 'healthy',
  stale: 'stale',
  retrying: 'retrying',
  failed: 'failed',
  never: 'never',
  disconnected: 'disconnected',
});

export function syncHealthState(status, now = Date.now()) {
  if (!status) return SYNC_HEALTH_STATES.disconnected;
  if (status.last_sync_error) {
    return isAutoRetryError(status.last_sync_error)
      ? SYNC_HEALTH_STATES.retrying
      : SYNC_HEALTH_STATES.failed;
  }
  if (!status.last_synced_at) return SYNC_HEALTH_STATES.never;
  const lastSynced = new Date(status.last_synced_at).getTime();
  if (Number.isFinite(lastSynced) && now - lastSynced > SYNC_STALE_AFTER_MS) {
    return SYNC_HEALTH_STATES.stale;
  }
  return SYNC_HEALTH_STATES.healthy;
}

export function summarizeSyncHealth(accounts = [], statuses = [], now = Date.now()) {
  const statusByAccount = new Map((statuses || []).map((row) => [row.trading_account_id, row]));
  const rows = accounts.map((account) => {
    const status = statusByAccount.get(account.id) || null;
    return {
      account,
      status,
      state: syncHealthState(status, now),
    };
  });
  const counts = rows.reduce((out, row) => {
    out[row.state] += 1;
    return out;
  }, Object.fromEntries(Object.values(SYNC_HEALTH_STATES).map((state) => [state, 0])));

  return { rows, counts, total: rows.length };
}
