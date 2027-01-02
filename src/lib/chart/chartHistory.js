/** Loading helpers for chart history pages and replay start dates. */
import { indexAtOrBefore, mergeReplayBars } from './chartReplay.js';

/** Tracks which data set the chart shows, so late responses for an older one are dropped. */
export function createLoadGeneration() {
  let current = 0;
  return {
    next() {
      current += 1;
      return current;
    },
    current: () => current,
    isCurrent: (token) => token === current,
  };
}

export const HISTORY_RETRY_DELAYS_MS = Object.freeze([1000, 3000, 8000]);
/** Pause before scroll-back is re-armed after every retry failed. */
export const HISTORY_RETRY_COOLDOWN_MS = 15000;

const defaultSleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Load one older page, retrying with backoff. Resolves to
 * { status: 'ok', rows } | { status: 'failed', error } | { status: 'stale' }.
 */
export async function loadHistoryPage(load, {
  isCurrent = () => true,
  delays = HISTORY_RETRY_DELAYS_MS,
  cooldownMs = HISTORY_RETRY_COOLDOWN_MS,
  sleep = defaultSleep,
} = {}) {
  let error = null;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    if (attempt > 0) {
      await sleep(delays[attempt - 1]);
      if (!isCurrent()) return { status: 'stale' };
    }
    try {
      const rows = await load();
      return isCurrent() ? { status: 'ok', rows } : { status: 'stale' };
    } catch (e) {
      if (!isCurrent()) return { status: 'stale' };
      error = e;
    }
  }
  if (cooldownMs > 0) await sleep(cooldownMs);
  return isCurrent() ? { status: 'failed', error } : { status: 'stale' };
}

export const MAX_REPLAY_HISTORY_PAGES = 16;
/** The date input has minute precision, so a start just under a minute early still counts. */
const MINUTE_MS = 60_000;

export function formatReplayDate(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export class ReplayHistoryError extends Error {
  constructor(reason, earliestTs) {
    const earliest = formatReplayDate(earliestTs);
    const messages = {
      limit: `That date is too far back to load for replay. The earliest time reached is ${earliest}. Choose a later date or a higher timeframe.`,
      exhausted: `No candles are available that far back. History starts at ${earliest}.`,
      failed: `Could not load candles back to that date. History is loaded from ${earliest}. Try again or choose a later date.`,
    };
    super(messages[reason] || messages.failed);
    this.name = 'ReplayHistoryError';
    this.reason = reason;
    // Round up so the suggested minute is not before the first bar.
    this.earliestTs = Math.ceil(earliestTs / MINUTE_MS) * MINUTE_MS;
  }
}

/**
 * Page backwards until `targetTs` is covered. Resolves to { bars, cursor }, or null when there
 * are no bars or the load went stale. Throws ReplayHistoryError when the date can't be reached.
 */
export async function resolveReplayStart({
  bars: initial, targetTs, fetchOlder, maxPages = MAX_REPLAY_HISTORY_PAGES, isCurrent = () => true,
}) {
  let bars = Array.isArray(initial) ? initial.slice() : [];
  if (!bars.length) return null;
  let reason = 'limit';
  for (let page = 0; page < maxPages && bars[0].timestamp - targetTs >= MINUTE_MS; page += 1) {
    let older;
    try {
      older = await fetchOlder(bars[0].timestamp);
    } catch {
      if (!isCurrent()) return null;
      reason = 'failed';
      break;
    }
    if (!isCurrent()) return null;
    const merged = mergeReplayBars(older, bars);
    if (merged[0].timestamp >= bars[0].timestamp) {
      reason = 'exhausted';
      break;
    }
    bars = merged;
  }
  const found = indexAtOrBefore(bars, targetTs);
  if (found >= 0) return { bars, cursor: found };
  if (bars[0].timestamp - targetTs < MINUTE_MS) return { bars, cursor: 0 };
  throw new ReplayHistoryError(reason, bars[0].timestamp);
}
