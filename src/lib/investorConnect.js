/** Investor-password connect / sync / disconnect panel: form, checks, status lines and copy. */
import { normalizePlatform, platformLabel } from './accounts.js';
import { isBrokerComingSoon } from '../data/mt5Brokers.js';
import { brokerFieldsForExisting } from './brokerServer.js';
import { AUTO_SYNC_HINT, formatSyncAgo, formatSyncExact, isAutoRetryError } from './syncStatus.js';

export const EMPTY_CONNECT = Object.freeze({
  platform: 'mt5',
  brokerId: '',
  serverChoice: '',
  customServer: '',
  brokerServer: '',
  brokerName: '',
  login: '',
  investorPassword: '',
});

/** A connect form for an account's platform, optionally prefilled from existing credentials. */
export function connectFormFor(platform, status = null, brokerName = '') {
  const plat = normalizePlatform(platform);
  if (!status || (!status.broker_server && !status.login)) {
    return { ...EMPTY_CONNECT, platform: plat };
  }
  return {
    ...EMPTY_CONNECT,
    platform: plat,
    ...brokerFieldsForExisting(status.broker_server, brokerName, plat),
    login: String(status.login || '').trim(),
    investorPassword: '',
  };
}

export function connectFormError(form) {
  if (!form.brokerId) return 'Choose your broker first.';
  if (isBrokerComingSoon(form.brokerId)) return 'This broker is coming soon.';
  if (!form.brokerServer.trim() || !form.login.trim() || !form.investorPassword) {
    return `${platformLabel(form.platform)} server, login, and investor password are all required.`;
  }
  return null;
}

export function connectCredentials(form, tradingAccountId) {
  return {
    tradingAccountId,
    brokerServer: form.brokerServer.trim(),
    login: form.login.trim(),
    investorPassword: form.investorPassword,
  };
}

/** The message connectAndVerifyInvestorCredentials throws when its wait is aborted. */
export const VERIFY_CANCELLED = 'Verification cancelled.';

export function isVerifyCancelled(err, signal) {
  return Boolean(signal?.aborted) || err?.message === VERIFY_CANCELLED;
}

export function verifyingNote(platform) {
  return `Checking login with the cloud bridge${normalizePlatform(platform) === 'mt4' ? ' — MT4 can take up to 2 minutes' : ''}…`;
}

/** The text above "Connect via investor password", by the account's saved platform. */
export function connectIntro(accountPlatform) {
  return normalizePlatform(accountPlatform) === 'mt4'
    ? 'Choose your broker and MT4 server, then paste a read-only investor password.'
    : 'Pick MT4 or MT5, choose your broker and server, then paste the read-only investor password.';
}

export function disconnectPrompt(accountName) {
  return {
    title: `Disconnect investor password for "${accountName}"?`,
    message: 'You will need to re-enter the investor password to sync via this method again.',
    confirmLabel: 'Disconnect',
    destructive: true,
  };
}

export const INVESTOR_COPY = Object.freeze({
  connected: 'Investor password connected',
  updated: 'Investor login updated',
  verifyFallback: 'Could not verify investor credentials.',
  verifyBackground: 'Login check continues in the background',
  syncFallback: 'Could not sync.',
  disconnectFallback: 'Could not disconnect.',
  platformHint: 'Choose MetaTrader 4 or 5 to match the account you are connecting.',
  connectCta: 'Connect via investor password',
  updateCta: 'Update login',
  updateIntro: 'Update your broker server, login, or investor password. Existing trade history is kept.',
  updatePasswordPlaceholder: 'Enter new investor password',
});

/**
 * Lines for a connected account. `error` is null, or `{ kind: 'retry' | 'failed', text, title }`
 * (`title` is a tooltip, null when none).
 */
export function investorStatusView(status, now = Date.now()) {
  if (!status) return null;
  const err = status.last_sync_error;
  let error = null;
  if (err && isAutoRetryError(err)) {
    error = { kind: 'retry', text: 'Sync server hiccup — retrying automatically. Nothing to fix on your side.', title: err };
  } else if (err) {
    error = { kind: 'failed', text: `Last sync failed: ${err}`, title: null };
  }
  return {
    serverLine: `${status.broker_server} · login ${status.login}`,
    synced: Boolean(status.last_synced_at),
    syncedText: status.last_synced_at
      ? `Synced ${formatSyncAgo(status.last_synced_at, now)} · ${AUTO_SYNC_HINT}`
      : 'Not synced yet',
    syncedTitle: formatSyncExact(status.last_synced_at),
    error,
  };
}
