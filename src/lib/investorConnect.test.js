import { describe, expect, it } from 'vitest';
import { formatSyncExact } from './syncStatus.js';
import {
  EMPTY_CONNECT,
  INVESTOR_COPY,
  connectCredentials,
  connectFormError,
  connectFormFor,
  connectIntro,
  disconnectPrompt,
  investorStatusView,
  isVerifyCancelled,
  verifyingNote,
} from './investorConnect.js';

const ready = { ...EMPTY_CONNECT, platform: 'mt4', brokerId: 'exness', brokerServer: ' Exness-Real7 ', login: ' 77 ', investorPassword: 'pw' };

describe('form', () => {
  it('starts blank on the account platform', () => {
    expect(connectFormFor('MT4')).toEqual({ ...EMPTY_CONNECT, platform: 'mt4' });
    expect(connectFormFor(undefined).platform).toBe('mt5');
  });

  it('prefills broker, server, and login when editing an existing connection', () => {
    const known = connectFormFor('mt4', { broker_server: 'Exness-Real7', login: '778899' });
    expect(known).toMatchObject({
      platform: 'mt4',
      brokerId: 'exness',
      serverChoice: 'Exness-Real7',
      customServer: '',
      brokerServer: 'Exness-Real7',
      login: '778899',
      investorPassword: '',
    });

    const custom = connectFormFor('mt5', { broker_server: 'MyCustomBroker-Live1', login: '12345' });
    expect(custom).toMatchObject({
      platform: 'mt5',
      brokerId: 'other',
      serverChoice: '__custom__',
      customServer: 'MyCustomBroker-Live1',
      brokerServer: 'MyCustomBroker-Live1',
      login: '12345',
      investorPassword: '',
    });

    const brokerHint = connectFormFor('mt5', { broker_server: 'Exness-MT5Real99', login: '555' }, 'Exness');
    expect(brokerHint).toMatchObject({
      platform: 'mt5',
      brokerId: 'exness',
      serverChoice: '__custom__',
      customServer: 'Exness-MT5Real99',
      brokerServer: 'Exness-MT5Real99',
      login: '555',
      investorPassword: '',
    });
  });

  it('checks broker, then server / login / password', () => {
    expect(connectFormError({ ...ready, brokerId: '' })).toBe('Choose your broker first.');
    expect(connectFormError({ ...ready, brokerId: 'xm' })).toBe('This broker is coming soon.');
    expect(connectFormError({ ...ready, login: ' ' })).toBe('MetaTrader 4 server, login, and investor password are all required.');
    expect(connectFormError(ready)).toBeNull();
  });

  it('trims the credentials', () => {
    expect(connectCredentials(ready, 'acc')).toEqual({ tradingAccountId: 'acc', brokerServer: 'Exness-Real7', login: '77', investorPassword: 'pw' });
  });
});

describe('verify', () => {
  it('recognises a cancelled wait', () => {
    expect(isVerifyCancelled(new Error('Verification cancelled.'), null)).toBe(true);
    expect(isVerifyCancelled(new Error('Bad login'), { aborted: true })).toBe(true);
    expect(isVerifyCancelled(new Error('Bad login'), { aborted: false })).toBe(false);
  });

  it('warns that MT4 is slow', () => {
    expect(verifyingNote('mt4')).toBe('Checking login with the cloud bridge — MT4 can take up to 2 minutes…');
    expect(verifyingNote('mt5')).toBe('Checking login with the cloud bridge…');
  });
});

describe('copy', () => {
  it('words the intro and the disconnect confirm', () => {
    expect(connectIntro('mt4')).toBe('Choose your broker and MT4 server, then paste a read-only investor password.');
    expect(connectIntro()).toBe('Pick MT4 or MT5, choose your broker and server, then paste the read-only investor password.');
    expect(disconnectPrompt('Gold')).toEqual({
      title: 'Disconnect investor password for "Gold"?',
      message: 'You will need to re-enter the investor password to sync via this method again.',
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    expect(INVESTOR_COPY.connected).toBe('Investor password connected');
  });
});

describe('investorStatusView', () => {
  const NOW = Date.parse('2026-11-26T12:00:00Z');
  const base = { broker_server: 'Exness-Real7', login: '77' };

  it('is null when not connected', () => {
    expect(investorStatusView(null, NOW)).toBeNull();
  });

  it('shows the server and the last sync', () => {
    const at = '2026-11-26T09:00:00Z';
    expect(investorStatusView({ ...base, last_synced_at: at }, NOW)).toEqual({
      serverLine: 'Exness-Real7 · login 77',
      synced: true,
      syncedText: 'Synced 3h ago · auto-syncs every 3h',
      syncedTitle: formatSyncExact(at),
      error: null,
    });
    expect(investorStatusView(base, NOW)).toMatchObject({ synced: false, syncedText: 'Not synced yet', syncedTitle: '' });
  });

  it('separates a bridge hiccup from a real failure', () => {
    const hiccup = "Our sync server couldn't start MetaTrader (code 5)";
    expect(investorStatusView({ ...base, last_sync_error: hiccup }, NOW).error).toEqual({
      kind: 'retry', text: 'Sync server hiccup — retrying automatically. Nothing to fix on your side.', title: hiccup,
    });
    expect(investorStatusView({ ...base, last_sync_error: 'Bad password' }, NOW).error).toEqual({
      kind: 'failed', text: 'Last sync failed: Bad password', title: null,
    });
  });
});
