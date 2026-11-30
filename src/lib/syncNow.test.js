import { describe, expect, it } from 'vitest';
import { formatSyncExact } from './syncStatus.js';
import {
  SYNC_COPY,
  connectInvestorMessage,
  parseSyncStage,
  syncButtonTitle,
  syncFootnote,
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

  it('labels each stage', () => {
    expect(syncStageLabel('queued:0', 'mt5')).toBe('Next in line for a free terminal…');
    expect(syncStageLabel('queued:2', 'mt5')).toBe('Waiting for a free terminal — about 2 ahead');
    expect(syncStageLabel('queued', 'mt5')).toBe('Waiting for a free terminal…');
    expect(syncStageLabel('connecting', 'mt4')).toBe('Connecting to MT4…');
    expect(syncStageLabel('fetching_history', 'mt5')).toBe('Fetching history…');
    expect(syncStageLabel('saving_trades', 'mt5')).toBe('Saving trades…');
    expect(syncStageLabel(null, 'mt5')).toBe('Syncing MT5…');
  });
});

describe('syncSteps', () => {
  it('starts on the first step without a stage', () => {
    expect(syncSteps(null, 'mt5').map((s) => s.status)).toEqual(['active', 'pending', 'pending', 'pending']);
  });

  it('marks earlier steps done', () => {
    const steps = syncSteps('fetching_history', 'mt4');
    expect(steps.map((s) => s.status)).toEqual(['done', 'done', 'active', 'pending']);
    expect(steps.map((s) => s.label)).toEqual([
      'Waiting for free terminal', 'Connecting to MT4', 'Fetching trade history', 'Saving trades',
    ]);
  });

  it('shows the queue position', () => {
    expect(syncSteps('queued:0', 'mt5')[0].label).toBe('Waiting for free terminal (next up)');
    expect(syncSteps('queued:4', 'mt5')[0].label).toBe('Waiting for free terminal (4 ahead)');
  });
});

describe('copy', () => {
  it('words the footnote', () => {
    expect(syncFootnote('queued:1', 'mt4')).toBe('You can leave — sync continues in the background');
    expect(syncFootnote('connecting', 'mt4')).toBe('MT4 can take up to a few minutes');
    expect(syncFootnote(null, 'mt5')).toBe('Usually finishes in under a minute');
  });

  it('words the progress heading', () => {
    expect(syncProgressCopy('Gold', 'mt5')).toEqual({ title: 'Syncing MT5 trades', lead: '“Gold”' });
    expect(syncProgressCopy('', 'mt4')).toEqual({ title: 'Syncing MT4 trades', lead: 'Pulling closed trades from MetaTrader 4.' });
    expect(syncProgressCopy('Gold', 'mt5', 'verify')).toEqual({ title: 'Connecting MT5', lead: '“Gold”' });
    expect(syncProgressCopy('', 'mt4', 'verify')).toEqual({
      title: 'Connecting MT4',
      lead: 'Checking investor login with the cloud bridge.',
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

  it('shows the live stage while busy', () => {
    expect(syncStatusSummary({ ...base, busy: true, status: { sync_stage: 'saving_trades' } })).toEqual({
      tone: 'busy', text: 'Saving trades…', title: null, short: 'Saving trades…',
    });
  });

  it('separates retrying from failed', () => {
    const retry = "Our sync server couldn't start MetaTrader (code 5)";
    expect(syncStatusSummary({ ...base, status: { last_sync_error: retry } })).toEqual({
      tone: 'retry', text: 'Sync server hiccup — retrying automatically', title: retry, short: 'Retrying',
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
