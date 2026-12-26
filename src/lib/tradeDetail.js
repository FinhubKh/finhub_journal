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

/** Compact holding duration between two ISO timestamps ("45s", "8m", "2h 15m", "1d 4h"), or null. */
export function formatTradeDuration(openTime, closeTime) {
  if (!openTime || !closeTime) return null;
  const start = Date.parse(openTime);
  const end = Date.parse(closeTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const totalSec = Math.round((end - start) / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) return remMin > 0 ? `${totalHours}h ${remMin}m` : `${totalHours}h`;
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/** Signed directional price move ("+3.49", "-12.50") + semantic tone, or null if prices are missing. */
export function formatPriceDelta(entryPrice, exitPrice, direction) {
  if (entryPrice == null || exitPrice == null || entryPrice === '' || exitPrice === '') return null;
  const entry = Number(entryPrice);
  const exit = Number(exitPrice);
  if (!Number.isFinite(entry) || !Number.isFinite(exit)) return null;
  const side = String(direction || '').toLowerCase();
  const diff = side === 'sell' ? entry - exit : exit - entry;
  const dec = (n) => {
    const s = String(n);
    const i = s.indexOf('.');
    return i === -1 ? 0 : Math.min(s.length - i - 1, 5);
  };
  const digits = Math.max(dec(entryPrice), dec(exitPrice), 2);
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
  return {
    text: `${sign}${Math.abs(diff).toFixed(digits)}`,
    tone: diff > 0 ? 'good' : diff < 0 ? 'bad' : 'neutral',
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
  const denomination = tradePnlDenomination(t, resolveTradeAccount);
  return {
    ...row,
    isSynced,
    isManual: !isSynced,
    sourceLabel: isSynced ? 'API' : 'Manual',
    accountBadge: row.account === '—' ? null : row.account,
    sessionBadge: t.session ? row.session : null,
    dateLong: fmtDateLong(t.date),
    denominationLabel: denomination === 'cent' ? '¢' : 'USD',
    pnlLabel: pnlFieldLabel(denomination),
    showPosition,
    positionTitle: isSynced ? 'Synced from MT4/5' : 'Position',
    journalTitle: isSynced ? 'Your journal entry' : 'Journal details',
    ticket: t.ticket ?? '—',
    duration: formatTradeDuration(t.open_time, t.close_time),
    priceDelta: formatPriceDelta(t.entry_price, t.exit_price, t.direction),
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
