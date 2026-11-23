import { accountTypeLabel, platformLabel, pnlDenominationLabel } from './accounts.js';
import { SIAC_STATUS_LABELS, resolveSiacStatus } from './siacEligibilityUi.js';

export const ACCOUNT_FALLBACK_COLOR = '#7c3aed';

/** The account's own colour (stripe / avatar), violet when unset. */
export function accountColor(account) {
  return account?.color || ACCOUNT_FALLBACK_COLOR;
}

/** Avatar letter: first character of the name, upper-cased; '?' when there is none. */
export function accountInitial(name) {
  return String(name || '').trim().charAt(0).toUpperCase() || '?';
}

/** "Live · Standard USD", optionally followed by " · MetaTrader 5". */
export function accountSummary(account, { platform = false } = {}) {
  const parts = [accountTypeLabel(account?.account_type), pnlDenominationLabel(account?.pnl_denomination)];
  if (platform) parts.push(platformLabel(account?.platform));
  return parts.join(' · ');
}

/** SIAC status for a list badge. Only "Eligible" carries a (good) tone. */
export function siacBadge(account) {
  const status = resolveSiacStatus(account);
  return {
    status,
    label: SIAC_STATUS_LABELS[status] || SIAC_STATUS_LABELS.unconfigured,
    tone: status === 'eligible' ? 'good' : 'neutral',
  };
}

export function accountLimitPrompt(max) {
  return {
    title: 'Account limit reached',
    message: `You can create at most ${max} trading accounts. Delete an existing account to add a new one.`,
    confirmLabel: 'Got it',
  };
}

export function removeAccountPrompt(account) {
  return {
    title: `Remove "${account.name}"?`,
    message: 'All synced trades for this account will be permanently deleted, and its investor login will be removed.',
    confirmLabel: 'Remove account',
  };
}

/** next: true to publish, false to unpublish. */
export function publishPrompt(account, next) {
  return {
    title: next ? `Publish "${account.name}"?` : `Unpublish "${account.name}"?`,
    message: next
      ? 'Anyone with the link can view stats and trade history (notes stay private).'
      : 'The public link and leaderboard listing will stop working until you publish again.',
    confirmLabel: next ? 'Publish' : 'Unpublish',
  };
}

export const REGENERATE_PROMPT = Object.freeze({
  title: 'Regenerate share link?',
  message: 'The current public URL will stop working immediately.',
  confirmLabel: 'Regenerate',
});

export function sharingText(isPublic) {
  return isPublic
    ? 'Anyone with the link can view stats and trade history. Notes stay private.'
    : 'Only you can see this account. Publish to share a read-only link.';
}
