import { describe, expect, it } from 'vitest';
import {
  SYNC_FAST_POLL_FOR_MS,
  SYNC_POLL_FAST_MS,
  SYNC_POLL_SLOW_MS,
  SYNC_WAIT_MS,
  syncPollDelayMs,
} from './syncPoll.js';

describe('syncPollDelayMs', () => {
  it('checks every half second while a normal sync runs, even after the bridge reports a stage', () => {
    expect(syncPollDelayMs(0)).toBe(SYNC_POLL_FAST_MS);
    expect(syncPollDelayMs(20_000)).toBe(500);
    expect(syncPollDelayMs(SYNC_FAST_POLL_FOR_MS - 1)).toBe(500);
  });

  it('slows down for long (MT4 cold start) waits', () => {
    expect(syncPollDelayMs(SYNC_FAST_POLL_FOR_MS)).toBe(SYNC_POLL_SLOW_MS);
    expect(syncPollDelayMs(4 * 60_000)).toBe(1500);
  });

  it('still waits long enough for an MT4 cold start', () => {
    expect(SYNC_WAIT_MS).toBeGreaterThanOrEqual(4 * 60_000);
  });
});
