/** How long "Sync now" waits for the bridge before giving up (MT4 cold starts take minutes). */
export const SYNC_WAIT_MS = 5 * 60 * 1000;

/** Poll fast while a sync normally finishes; MT5 syncs land well inside this window. */
export const SYNC_FAST_POLL_FOR_MS = 90 * 1000;
export const SYNC_POLL_FAST_MS = 500;
export const SYNC_POLL_SLOW_MS = 1500;

/** Delay before the next sync-status check, given how long the wait has run. */
export function syncPollDelayMs(elapsedMs) {
  return elapsedMs < SYNC_FAST_POLL_FOR_MS ? SYNC_POLL_FAST_MS : SYNC_POLL_SLOW_MS;
}
