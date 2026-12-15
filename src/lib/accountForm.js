/**
 * Add / edit trading-account form: defaults, wizard steps, validation, request bodies and copy.
 * Classic AccountFormModal and the v2 one both run on this (through useAccountForm).
 */
import {
  ACCOUNT_COLORS,
  accountTypeLabel,
  normalizePlatform,
  normalizePnlDenomination,
  normalizeRiskTrack,
  normalizeSlug,
  platformLabel,
  pnlDenominationLabel,
  riskTrackLabel,
} from './accounts.js';
import { SIAC_ENABLED } from './siacView.js';

export const EMPTY_ACCOUNT_FORM = Object.freeze({
  name: '',
  accountType: 'live',
  pnlDenomination: 'usd',
  platform: 'mt5',
  riskTrack: '',
  brokerId: '',
  serverChoice: '',
  customServer: '',
  brokerServer: '',
  brokerName: '',
  mt5Login: '',
  investorPassword: '',
});

/** Edit form values for an existing account (the edit form has no broker / login fields). */
export function accountToForm(account) {
  return {
    name: account.name || '',
    accountType: account.account_type || 'live',
    pnlDenomination: normalizePnlDenomination(account.pnl_denomination),
    platform: normalizePlatform(account.platform),
    riskTrack: normalizeRiskTrack(account.risk_track) || '',
  };
}

export function createWizardSteps(platform = 'mt5') {
  const plat = platformLabel(platform);
  return [
    { id: 'basics', title: 'Account details', hint: 'Name this account and set platform / type / currency.' },
    { id: 'broker', title: 'Choose your broker', hint: 'Type or pick from popular brokers.' },
    { id: 'server', title: `Select ${plat} server`, hint: 'Exact server name from the MetaTrader login box.' },
    { id: 'credentials', title: 'Login & investor password', hint: 'Use the investor (read-only) password — not the master password.' },
    { id: 'review', title: 'Review & create', hint: 'We’ll verify the investor login after creating the account.' },
  ];
}

/** Error for one wizard step, or null. */
export function validateAccountStep(id, form) {
  const plat = platformLabel(form.platform);
  if (id === 'basics' && !form.name.trim()) return 'Account name is required.';
  if (id === 'broker' && !form.brokerId) return 'Choose your broker.';
  if (id === 'server' && !form.brokerServer.trim()) return `Pick or type the exact ${plat} server.`;
  if (id === 'credentials' && (!form.mt5Login.trim() || !form.investorPassword)) {
    return `${plat} login and investor password are required.`;
  }
  return null;
}

/** The first wizard step that fails: `{ index, error }`, or null when all pass. */
export function firstInvalidStep(steps, form) {
  for (let index = 0; index < steps.length; index += 1) {
    const error = validateAccountStep(steps[index].id, form);
    if (error) return { index, error };
  }
  return null;
}

/** Last check before saving, in classic's order. Error text or null. */
export function accountSubmitError(form, isEdit) {
  if (!form.name.trim()) return 'Account name is required.';
  if (isEdit) return null;
  if (!form.brokerId) return 'Choose your broker first.';
  if (!form.brokerServer.trim() || !form.mt5Login.trim() || !form.investorPassword) {
    return `${platformLabel(form.platform)} server, login, and investor password are required.`;
  }
  return null;
}

export function accountLimitError(max) {
  return `You can create at most ${max} trading accounts.`;
}

/** Insert body for a new account. `existingCount` picks the colour and the default flag. */
export function accountInsertBody(form, existingCount) {
  const name = form.name.trim();
  return {
    name,
    slug: normalizeSlug(name),
    account_type: form.accountType,
    platform: normalizePlatform(form.platform),
    pnl_denomination: form.pnlDenomination,
    risk_track: normalizeRiskTrack(form.riskTrack),
    color: ACCOUNT_COLORS[existingCount % ACCOUNT_COLORS.length],
    is_default: existingCount === 0,
    connection_status: 'investor',
    broker: (form.brokerName || form.brokerServer).trim() || null,
  };
}

/** PATCH body for an edit. */
export function accountUpdateBody(form) {
  const name = form.name.trim();
  return {
    name,
    slug: normalizeSlug(name),
    account_type: form.accountType,
    platform: normalizePlatform(form.platform),
    pnl_denomination: normalizePnlDenomination(form.pnlDenomination),
    risk_track: normalizeRiskTrack(form.riskTrack),
  };
}

/**
 * The edit update in two parts. `details` (name, slug, type, platform, track) is saved first:
 * it is the part that can fail on its own (e.g. a duplicate name's slug), so it fails before
 * any trades are rescaled. `currency` is saved last, right after the rescale, so nothing
 * likely to fail sits between rescaling the trades and recording the new currency.
 */
export function splitAccountUpdate(form) {
  const { pnl_denomination: currency, ...details } = accountUpdateBody(form);
  return { details, currency: { pnl_denomination: currency } };
}

/**
 * Whether the edit still has to save the account's currency: compared with what the row has
 * stored, not with the trades' rescale. After a rescale whose currency save failed, a retry
 * rescales nothing but must still save the currency.
 */
export function currencySaveNeeded(storedDenom, formDenom) {
  return normalizePnlDenomination(storedDenom) !== normalizePnlDenomination(formDenom);
}

/**
 * How an edit saves the form's currency, from the currency the stored trades are in and the one
 * the account row has stored:
 * - 'none': both already match the form.
 * - 'rpc': one change_account_currency call rescales the trades and saves the currency in one
 *   transaction (or, before that migration runs, the 'steps' below).
 * - 'steps': an earlier attempt in this form rescaled the trades but failed to save the row's
 *   currency. Finish it step by step (rescale only what is still needed, then save the row), so
 *   the trades are never rescaled twice.
 */
export function currencySavePath(tradesDenom, rowDenom, formDenom) {
  const trades = normalizePnlDenomination(tradesDenom);
  const row = normalizePnlDenomination(rowDenom);
  const to = normalizePnlDenomination(formDenom);
  if (trades !== row) return 'steps';
  return trades === to ? 'none' : 'rpc';
}

/** connectAndVerifyInvestorCredentials params for the wizard's login step. */
export function wizardCredentials(form, tradingAccountId) {
  return {
    tradingAccountId,
    brokerServer: form.brokerServer.trim(),
    login: form.mt5Login.trim(),
    investorPassword: form.investorPassword,
  };
}

/**
 * Rescale needed to bring the stored trades (currently in `tradesDenom`) to the form's currency.
 * `changed` is false when they already match.
 */
export function denominationChange(tradesDenom, formDenom) {
  const from = normalizePnlDenomination(tradesDenom);
  const to = normalizePnlDenomination(formDenom);
  return { from, to, changed: from !== to };
}

export function currencyChangePrompt(to) {
  return {
    title: 'Change account currency?',
    message: to === 'cent'
      ? 'Existing trade PnL will be multiplied by 100 so amounts match MetaTrader cent accounts (¢).'
      : 'Existing trade PnL will be divided by 100 so amounts match USD ($).',
    confirmLabel: 'Update trades',
  };
}

/** The notice after an edit that rescaled trades, or null when none changed. */
export function adjustedTradesNotice(count) {
  if (!(count > 0)) return null;
  return { title: 'Account saved', message: `Adjusted PnL on ${count} trade${count === 1 ? '' : 's'}.` };
}

export function accountSaveError(err, isEdit) {
  const raw = String(err?.message || '').trim();
  if (/trading_accounts_user_id_slug_key|duplicate key.*slug/i.test(raw) || String(err?.code || '') === '23505') {
    return 'An account with that name already exists. Try a different name.';
  }
  return raw || `Could not ${isEdit ? 'save' : 'add'} account.`;
}

export function accountFormTitle(isEdit, account) {
  return isEdit ? `Edit account — ${account?.name || ''}` : 'New trading account';
}

/** Rows of the wizard's review step. `title` is the tooltip of a truncated value. */
export function accountReviewRows(form) {
  const rows = [
    { label: 'Name', value: form.name.trim() || '—' },
    { label: 'Platform', value: platformLabel(form.platform) },
    { label: 'Type', value: accountTypeLabel(form.accountType) },
    { label: 'Currency', value: pnlDenominationLabel(form.pnlDenomination) },
  ];
  if (SIAC_ENABLED) rows.push({ label: 'Risk track', value: riskTrackLabel(form.riskTrack) });
  rows.push(
    { label: 'Sync', value: 'Investor password' },
    { label: 'Broker', value: form.brokerName || '—' },
    { label: 'Server', value: form.brokerServer || '—', title: form.brokerServer, truncate: true },
    { label: 'Login', value: form.mt5Login || '—' },
  );
  return rows;
}

export const ACCOUNT_FORM_COPY = Object.freeze({
  verified: 'Account created — investor password verified',
  verifyFailed: 'Account created, but investor login failed. Reconnect credentials on the account page.',
  noId: 'Account was created but no id was returned.',
  createNamePlaceholder: 'e.g. ST Markets Live, Personal',
  editNamePlaceholder: 'e.g. FTMO Cent, Personal',
  createPlatformHint: 'Syncs with your read-only investor password — nothing to install, your PC can be off.',
  editPlatformHint: 'Syncs with your read-only investor password — nothing to install.',
  riskTrackHint: 'Master or EA eligibility is auto-checked from journal history. You can change this later.',
  passwordNote: 'We encrypt the password before storing it.',
});
