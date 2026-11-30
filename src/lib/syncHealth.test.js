import { describe, expect, it } from 'vitest';
import { SYNC_STALE_AFTER_MS, summarizeSyncHealth, syncHealthState } from './syncHealth';

const NOW = Date.parse('2026-11-30T12:00:00Z');

describe('sync health', () => {
  it('classifies account connection and freshness states', () => {
    expect(syncHealthState(null, NOW)).toBe('disconnected');
    expect(syncHealthState({}, NOW)).toBe('never');
    expect(syncHealthState({ last_synced_at: '2026-11-30T11:00:00Z' }, NOW)).toBe('healthy');
    expect(syncHealthState({ last_synced_at: new Date(NOW - SYNC_STALE_AFTER_MS - 1).toISOString() }, NOW)).toBe('stale');
    expect(syncHealthState({ last_sync_error: 'Could not connect' }, NOW)).toBe('failed');
    expect(syncHealthState({ last_sync_error: "Our sync server couldn't start MetaTrader" }, NOW)).toBe('retrying');
  });

  it('summarizes every account, including accounts without credentials', () => {
    const summary = summarizeSyncHealth(
      [{ id: 'a1', name: 'Main' }, { id: 'a2', name: 'Backup' }],
      [{ trading_account_id: 'a1', last_synced_at: '2026-11-30T11:00:00Z' }],
      NOW,
    );

    expect(summary.total).toBe(2);
    expect(summary.counts.healthy).toBe(1);
    expect(summary.counts.disconnected).toBe(1);
    expect(summary.rows[1].account.name).toBe('Backup');
  });
});
