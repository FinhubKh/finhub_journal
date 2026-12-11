import { describe, expect, it } from 'vitest';
import { formatSyncExact } from './syncStatus.js';
import {
  SYNC_COPY,
  connectInvestorMessage,
  parseSyncStage,
  syncButtonTitle,
  SYNC_MODAL_DELAY_MS,
  syncFootnote,
  syncModalDelayMs,
  syncResultMessage,
  syncProgressCopy,
  syncStageLabel,
  syncStatusSummary,
  syncSteps,
} from './syncNow.js';

describe('stages', () => {
  it('parses queue positions', () => {
    expect(parseSyncStage('queued:3')).toEqual({ name: 'queued', queueAhead: 3 });
    expect(parseSyncStage('queued')).toEqual({ name: 'queued', queueAhead: null });
    expect(parseSyncStage('connecting')).toEqual({ name: 'connecting', queueAhead: null });
    expect(parseSyncStage(null)).toEqual({ name: null, queueAhead: null });
  });

  it('labels stages without exposing internals', () => {
    expect(syncStageLabel('queued:0', 'mt5')).toBe('Starting sync…');
    expect(syncStageLabel('queued:2', 'mt5')).toBe('Starting sync…');
    expect(syncStageLabel('queued', 'mt5')).toBe('Starting sync…');
    expect(syncStageLabel('connecting', 'mt4')).toBe('Updating MT4 trades…');
    expect(syncStageLabel('fetching_history', 'mt5')).toBe('Updating MT5 trades…');
    expect(syncStageLabel('saving_trades', 'mt5')).toBe('Updating MT5 trades…');
    expect(syncStageLabel(null, 'mt5')).toBe('Syncing MT5…');
  });
});

describe('syncSteps', () => {
  it('returns a single opaque active step', () => {
    expect(syncSteps('fetching_history', 'mt4')).toEqual([
      { stage: 'sync', label: 'Updating MT4 trades…', status: 'active' },
    ]);
  });
});

describe('copy', () => {
  it('words the footnote', () => {
    expect(syncFootnote('queued:1', 'mt4')).toBe('You can leave — sync continues in the background');
    expect(syncFootnote('connecting', 'mt4')).toBe('This can take up to a few minutes');
    expect(syncFootnote(null, 'mt5')).toBe('Usually takes 10–20 seconds');
  });

  it('words the progress heading', () => {
    expect(syncProgressCopy('Gold', 'mt5')).toEqual({ title: 'Syncing MT5 trades', lead: '“Gold”' });
    expect(syncProgressCopy('', 'mt4')).toEqual({ title: 'Syncing MT4 trades', lead: 'Updating closed trades from MetaTrader 4.' });
    expect(syncProgressCopy('Gold', 'mt5', 'verify')).toEqual({ title: 'Connecting MT5', lead: '“Gold”' });
    expect(syncProgressCopy('', 'mt4', 'verify')).toEqual({
      title: 'Connecting MT4',
      lead: 'Verifying your investor login.',
    });
  });

  it('keeps the toast and dialog wording', () => {
    expect(SYNC_COPY.success).toBe('Trades updated');
    expect(connectInvestorMessage('Gold')).toBe('Connect investor password for "Gold" in Accounts first.');
  });
});

describe('syncButtonTitle', () => {
  const base = { singleAccount: true, loadingStatus: false, hasInvestor: true, busy: false, platform: 'mt5' };
  it('explains why the button is unavailable', () => {
    expect(syncButtonTitle({ ...base, singleAccount: false })).toBe('Switch to a single account to sync');
    expect(syncButtonTitle({ ...base, hasInvestor: false })).toBe('Connect investor password in Accounts to sync');
    expect(syncButtonTitle({ ...base, loadingStatus: true })).toBe('Loading sync status…');
    expect(syncButtonTitle({ ...base, busy: true })).toBe('Waiting for MT5 sync to finish…');
    expect(syncButtonTitle(base)).toBe('Sync MT5 trades for this account');
  });
});

describe('syncStatusSummary', () => {
  const NOW = Date.parse('2026-11-25T12:00:00Z');
  const base = { singleAccount: true, hasInvestor: true, loadingStatus: false, busy: false, platform: 'mt5', now: NOW };

  it('is null in portfolio view and while loading', () => {
    expect(syncStatusSummary({ ...base, singleAccount: false })).toBeNull();
    expect(syncStatusSummary({ ...base, hasInvestor: false, loadingStatus: true })).toBeNull();
  });

  it('reports a missing connection', () => {
    expect(syncStatusSummary({ ...base, hasInvestor: false })).toEqual({
      tone: 'disconnected', text: 'Investor sync not connected', title: null, short: null,
    });
  });

  it('shows opaque busy copy while syncing', () => {
    expect(syncStatusSummary({ ...base, busy: true, status: { sync_stage: 'saving_trades' } })).toEqual({
      tone: 'busy', text: 'Updating MT5 trades…', title: null, short: 'Updating MT5 trades…',
    });
  });

  it('separates retrying from failed', () => {
    const retry = "Our sync server couldn't start MetaTrader (code 5)";
    expect(syncStatusSummary({ ...base, status: { last_sync_error: retry } })).toEqual({
      tone: 'retry', text: 'Temporary sync issue — retrying automatically', title: retry, short: 'Retrying',
    });
    expect(syncStatusSummary({ ...base, status: { last_sync_error: 'Bad password' } })).toEqual({
      tone: 'failed', text: 'Last failed: Bad password', title: 'Bad password', short: 'Failed',
    });
  });

  it('shows the last sync time, else never', () => {
    const at = '2026-11-25T09:00:00Z';
    expect(syncStatusSummary({ ...base, status: { last_synced_at: at } })).toEqual({
      tone: 'synced', text: 'Synced 3h ago · auto-syncs every 3h', title: formatSyncExact(at), short: '3h ago',
    });
    expect(syncStatusSummary({ ...base, status: {} })).toEqual({ tone: 'never', text: 'Not synced yet', title: null, short: 'Never' });
  });
});

describe('sync result', () => {
  it('says what the sync changed', () => {
    expect(syncResultMessage({ new: 3, updated: 0 })).toBe('3 new trades added');
    expect(syncResultMessage({ new: 1, updated: 0 })).toBe('1 new trade added');
    expect(syncResultMessage({ new: 0, updated: 2 })).toBe('2 trades updated');
    expect(syncResultMessage({ new: 0, updated: 1 })).toBe('1 trade updated');
    expect(syncResultMessage({ new: 2, updated: 1 })).toBe('2 new trades · 1 trade updated');
    expect(syncResultMessage({ new: 0, updated: 0 })).toBe('Already up to date');
  });

  it('falls back to the generic message without a summary', () => {
    expect(syncResultMessage(null)).toBe(SYNC_COPY.success);
    expect(syncResultMessage(undefined)).toBe(SYNC_COPY.success);
    expect(syncResultMessage({})).toBe(SYNC_COPY.success);
  });
});

describe('progress dialog timing', () => {
  it('waits before showing the dialog for an account that has synced before', () => {
    expect(syncModalDelayMs({ last_synced_at: '2026-12-11T05:00:00Z' })).toBe(SYNC_MODAL_DELAY_MS);
    expect(SYNC_MODAL_DELAY_MS).toBe(15000);
  });

  it('shows it at once for a first sync', () => {
    expect(syncModalDelayMs({ last_synced_at: null })).toBe(0);
    expect(syncModalDelayMs(null)).toBe(0);
  });
});
