import { normalizePnlDenomination, toDisplayPnl } from './format.js';

export function tradesSumForDay(trades) {
  return trades.reduce((s, t) => s + (Number(t.pnl_usd) || 0), 0);
}

export function resolveDayTradeCount(trades, override) {
  if (override != null && override.trade_count != null) {
    return Math.max(0, Number(override.trade_count) || 0);
  }
  return trades.length;
}

export function toneFromPnl(pnl, active) {
  if (!active) return 'none';
  if (pnl > 0) return 'win';
  if (pnl < 0) return 'loss';
  return 'be';
}

export function overridesToMap(rows) {
  const map = {};
  rows.forEach((row) => { map[row.date] = row; });
  return map;
}

/**
 * Starting values of the day editor. An override wins over the synced trades; a day with
 * nothing synced and no override starts blank.
 */
export function dailyPnlInitial({ tradesSum, tradeCount = 0, override, denomination = 'usd' }) {
  const hasOverride = Boolean(override);
  const startingPnl = hasOverride ? override.pnl_usd : tradesSum;
  const rounded = Number(toDisplayPnl(startingPnl, denomination).toFixed(2));
  const startingCount = hasOverride && override.trade_count != null ? override.trade_count : tradeCount;
  return {
    pnl: rounded === 0 && !hasOverride && tradeCount === 0 ? '' : String(rounded),
    count: hasOverride || tradeCount > 0 ? String(startingCount) : '',
    notes: override?.notes || '',
  };
}

/** `{ error }`, or `{ pnl, tradeCount }` as numbers. Checks run in the classic order. */
export function validateDailyPnl({ pnl, count }) {
  const rawPnl = String(pnl ?? '').trim();
  const rawCount = String(count ?? '').trim();
  if (rawPnl === '') return { error: 'Enter a PnL amount.' };
  if (rawCount === '') return { error: 'Enter the number of trades.' };
  const value = parseFloat(rawPnl);
  const tradeCount = parseInt(rawCount, 10);
  if (Number.isNaN(value)) return { error: 'Enter a valid PnL number.' };
  if (Number.isNaN(tradeCount) || tradeCount < 0) return { error: 'Trade count must be 0 or greater.' };
  return { pnl: value, tradeCount };
}

export function dailyPnlPlaceholder(denomination) {
  return normalizePnlDenomination(denomination) === 'cent' ? 'e.g. 12500' : 'e.g. 125.50';
}

/** "Tuesday, November 3, 2026" in the viewer's locale. */
export function dayEditorLabel(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function tradeCountLabel(n) {
  return `${n} trade${n !== 1 ? 's' : ''}`;
}
