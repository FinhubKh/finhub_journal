import { tradePnlDenomination } from './accounts.js';
import {
  capitalize,
  fmtBalance,
  fmtDateShort,
  fmtDateTimeShort,
  fmtLot,
  fmtPnlStrict,
  fmtPrice,
  fmtTradeR,
  tradeRValue,
} from './format.js';
import { CASHFLOW_RESULTS } from './tradeLog.js';

export const LOG_EMPTY_FILTERS = { result: '', session: '', from: '', to: '' };

export const RESULT_OPTIONS = [
  { value: '', label: 'All results' },
  { value: 'win', label: 'Win' },
  { value: 'loss', label: 'Loss' },
  { value: 'be', label: 'BE' },
  { value: 'deposit', label: 'Deposit' },
  { value: 'withdrawal', label: 'Withdrawal' },
];

export const SESSION_LABELS = Object.freeze({ asian: 'Asian', london: 'London', ny: 'New York' });

/** Display label for a session value ('ny' → 'New York'); unknown values are capitalized. */
export function sessionLabel(value) {
  return SESSION_LABELS[value] || capitalize(value);
}

export const SESSION_OPTIONS = [
  { value: '', label: 'All sessions' },
  ...Object.entries(SESSION_LABELS).map(([value, label]) => ({ value, label })),
];

/** Page bookkeeping; `page` is clamped into [1, totalPages]. */
export function pageInfo(total, page, pageSize) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageSafe = Math.min(Math.max(1, page), totalPages);
  const pageStart = total === 0 ? 0 : (pageSafe - 1) * pageSize;
  return { totalPages, pageSafe, pageStart, pageEnd: Math.min(pageStart + pageSize, total) };
}

/** 'trade' normally; 'deposit' / 'withdrawal' when filtering cashflows. */
export function rowNounFor(result) {
  if (!CASHFLOW_RESULTS.has(result)) return 'trade';
  return result === 'withdrawal' ? 'withdrawal' : 'deposit';
}

export function countLabel(count, noun) {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

export function hasActiveFilters(filters) {
  return Object.values(filters).some((v) => v !== '');
}

/** "Main · Balance $1500.00 · 42 trades · filtered from 80" */
export function logSubtitle({
  isPortfolio,
  accountName,
  balance,
  denomination,
  total,
  noun,
  filtered = false,
  unfilteredTotal = 0,
}) {
  const parts = [isPortfolio ? 'All accounts' : accountName || 'Account'];
  if (balance != null) parts.push(`Balance ${fmtBalance(balance, denomination)}`);
  parts.push(countLabel(total, noun));
  if (filtered && unfilteredTotal > 0) parts.push(`filtered from ${unfilteredTotal}`);
  return parts.join(' · ');
}

export function pagerText({ total, pageStart, pageEnd, pageSize, noun }) {
  return total > pageSize ? `Showing ${pageStart + 1}–${pageEnd} of ${total}` : countLabel(total, noun);
}

const GOOD_RESULTS = new Set(['win', 'deposit', 'credit', 'bonus']);
const BAD_RESULTS = new Set(['loss', 'withdrawal', 'charge']);

/** Badge tone for a trade / cashflow result. */
export function resultTone(result) {
  if (GOOD_RESULTS.has(result)) return 'good';
  if (BAD_RESULTS.has(result)) return 'bad';
  return 'warn';
}

const SYNCED_SOURCES = new Set(['api', 'investor_bridge']);

/** Synced from MetaTrader (API or investor bridge) rather than logged by hand. */
export function isSyncedTrade(t) {
  return SYNCED_SOURCES.has(t?.source);
}

/** Display model for one trade-log row (trade or cashflow). */
export function tradeRowView(t, { avgLoss = 0, resolveTradeAccount } = {}) {
  const isCashflow = Boolean(t.isCashflow);
  const r = isCashflow ? null : tradeRValue(t, avgLoss);
  const standard = t.result === 'win' || t.result === 'loss' || t.result === 'be';
  let rTone = 'neutral';
  if (!isCashflow) rTone = (r || 0) > 0 ? 'good' : (r || 0) < 0 ? 'bad' : 'warn';

  return {
    id: t.id,
    isCashflow,
    clickable: !isCashflow,
    deletable: !isCashflow && !isSyncedTrade(t),
    date: fmtDateShort(t.date),
    symbol: t.symbol || '—',
    side: t.direction ? String(t.direction).toUpperCase() : '—',
    lot: fmtLot(t.lot_size),
    open: isCashflow ? '—' : fmtPrice(t.entry_price),
    close: isCashflow ? '—' : fmtPrice(t.exit_price),
    openedAt: isCashflow ? '—' : fmtDateTimeShort(t.open_time),
    closedAt: isCashflow ? '—' : fmtDateTimeShort(t.close_time),
    account: (typeof resolveTradeAccount === 'function' ? resolveTradeAccount(t)?.name : null) || t.account || '—',
    resultLabel: standard ? t.result : capitalize(t.result),
    resultTone: resultTone(t.result),
    r: isCashflow ? '—' : fmtTradeR(t, avgLoss),
    rTone,
    pnl: fmtPnlStrict(t.pnl_usd, tradePnlDenomination(t, resolveTradeAccount)),
    pnlTone: (Number(t.pnl_usd) || 0) >= 0 ? 'good' : 'bad',
    session: t.session ? sessionLabel(t.session) : '—',
    notes: t.notes || '—',
  };
}
