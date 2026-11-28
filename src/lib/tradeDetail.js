import { tradePnlDenomination } from './accounts.js';
import { fmtDateLong, pnlFieldLabel } from './format.js';
import { isSyncedTrade, tradeRowView } from './tradeLogView.js';

/** Session picker on trade forms (the trade detail and the manual-trade form). */
export const TRADE_SESSION_OPTIONS = Object.freeze([
  { value: '', label: 'Select...' },
  { value: 'asian', label: 'Asian' },
  { value: 'london', label: 'London' },
  { value: 'ny', label: 'New York' },
]);

/** Labels a screenshot can carry (the API falls back to Entry for anything else). */
export const SCREENSHOT_LABEL_OPTIONS = Object.freeze([
  { value: 'Entry', label: 'Entry' },
  { value: 'HTF', label: 'HTF' },
  { value: 'Exit', label: 'Exit' },
  { value: 'Other', label: 'Other' },
]);

export const DELETE_TRADE_PROMPT = Object.freeze({
  title: 'Delete trade?',
  message: 'This trade and its screenshots will be removed permanently.',
  confirmLabel: 'Delete',
  destructive: true,
});

/** Form values for a trade's journal entry. */
export function annotationDraft(trade) {
  return {
    session: trade?.session || '',
    rVal: trade?.r_value ?? '',
    notes: trade?.notes || '',
  };
}

/** PATCH body for updateTradeAnnotation: blanks become null. */
export function annotationPayload({ session, rVal, notes }) {
  return {
    r_value: rVal !== '' ? parseFloat(rVal) : null,
    session: session || null,
    notes: notes || null,
  };
}

/**
 * Everything the trade-detail modal shows. Builds on the Log's row model, so the detail
 * repeats the exact values and tones of the row that was clicked.
 */
export function tradeDetailView(t, { avgLoss = 0, resolveTradeAccount } = {}) {
  const row = tradeRowView(t, { avgLoss, resolveTradeAccount });
  const isSynced = isSyncedTrade(t);
  const showPosition = isSynced
    || t.entry_price != null
    || t.exit_price != null
    || Boolean(t.open_time)
    || Boolean(t.close_time);
  return {
    ...row,
    isSynced,
    isManual: !isSynced,
    sourceLabel: isSynced ? 'API' : 'Manual',
    accountBadge: row.account === '—' ? null : row.account,
    sessionBadge: t.session ? row.session : null,
    dateLong: fmtDateLong(t.date),
    pnlLabel: pnlFieldLabel(tradePnlDenomination(t, resolveTradeAccount)),
    showPosition,
    positionTitle: isSynced ? 'Synced from MT4/5' : 'Position',
    journalTitle: isSynced ? 'Your journal entry' : 'Journal details',
    ticket: t.ticket ?? '—',
  };
}

/** The first image item of a paste (a DataTransferItemList or an array), or null. */
export function pastedImageItem(items) {
  return Array.from(items || []).find((item) => String(item?.type || '').startsWith('image/')) || null;
}

/** Whether the uploader shows (room left, list loaded) and whether the limit note shows. */
export function screenshotState({ count, loading, max }) {
  return {
    showUploader: count < max && !loading,
    atLimit: count >= max,
  };
}
