import { fromDisplayPnl, normalizePnlDenomination, pnlFieldLabel } from './format.js';

export const MANUAL_RESULT_OPTIONS = Object.freeze([
  { value: 'win', label: 'Win' },
  { value: 'loss', label: 'Loss' },
  { value: 'be', label: 'BE' },
]);

export const MANUAL_TRADE_COPY = Object.freeze({
  noAccount: 'Create a trading account in Settings first.',
  saveFailed: 'Could not save manual trade.',
  notCreated: 'Trade was not created',
  screenshotFailedTitle: 'Screenshot upload failed',
});

/** The trade row exists even though a screenshot failed. */
export function screenshotFailedMessage(reason) {
  return `Your trade was saved, but a screenshot could not be uploaded (${reason}). You can add it from the trade's detail.`;
}

/** Local calendar date as YYYY-MM-DD. */
export function todayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** A fresh form: today, a win, and the active (else first) account. */
export function manualTradeDefaults({ activeAccount, tradingAccounts = [], now } = {}) {
  return {
    date: todayIso(now),
    result: 'win',
    rValue: '',
    pnl: '',
    session: '',
    notes: '',
    accountId: activeAccount?.id || tradingAccounts[0]?.id || '',
  };
}

/** The picked account, else the active one (null when there is neither). */
export function resolveManualAccount(tradingAccounts, accountId, activeAccount) {
  return tradingAccounts.find((a) => a.id === accountId) || activeAccount || null;
}

export function accountOptions(tradingAccounts) {
  return tradingAccounts.map((a) => ({ value: a.id, label: a.name }));
}

/** Label and placeholder of the PnL field for the picked account's currency. */
export function manualPnlField(pnlDenomination) {
  const denomination = normalizePnlDenomination(pnlDenomination);
  return {
    label: pnlFieldLabel(denomination),
    placeholder: denomination === 'cent' ? 'e.g. 1250' : '0.00',
  };
}

/** insertTrade body. Blank R / PnL are 0; blank notes / session are null. */
export function buildManualTrade({ date, result, rValue, pnl, notes, session }, account) {
  const denomination = normalizePnlDenomination(account.pnl_denomination);
  return {
    date,
    result,
    r_value: rValue !== '' ? Number(rValue) : 0,
    pnl_usd: pnl !== '' ? fromDisplayPnl(pnl, denomination) : 0,
    notes: notes.trim() || null,
    session: session || null,
    source: 'manual',
    account: account.name,
    account_id: account.id,
  };
}

/**
 * Adds picked files to the pending screenshots, at most `max` in total. Invalid files are
 * skipped; `error` is the message of the last one (null when every file was fine).
 * `validate` throws for a bad file; `createId` / `createPreview` make each entry.
 */
export function addPendingScreenshots(pending, files, { max, validate, createId, createPreview }) {
  const next = [...pending];
  let error = null;
  for (const file of Array.from(files || [])) {
    try {
      validate(file);
    } catch (err) {
      error = err.message;
      continue;
    }
    if (next.length >= max) break;
    next.push({ id: createId(), file, label: 'Entry', preview: createPreview(file) });
  }
  return { pending: next.slice(0, max), error };
}
