import { accountTypeLabel, normalizeRiskTrack, pnlDenominationLabel } from './accounts.js';
import { fmtDateShort } from './format.js';

export const SHARE_PAGE_SIZE = 20;

/** One page of the shared trade log; out-of-range pages clamp to the last page. */
export function sharePage(trades, page) {
  const list = trades || [];
  const totalPages = Math.max(1, Math.ceil(list.length / SHARE_PAGE_SIZE));
  const pageSafe = Math.min(Math.max(1, page), totalPages);
  const pageStart = (pageSafe - 1) * SHARE_PAGE_SIZE;
  return { totalPages, pageSafe, pageStart, pageTrades: list.slice(pageStart, pageStart + SHARE_PAGE_SIZE) };
}

/** Average size of losing trades (for R when the account has no avgLoss stat). */
export function avgLossOf(trades) {
  const losses = (trades || []).filter((t) => t.result === 'loss');
  if (!losses.length) return 0;
  return Math.abs(losses.reduce((s, t) => s + (Number(t.pnl_usd) || 0), 0)) / losses.length;
}

/** Headline of the sign-up gate shown to guests. */
export function gateHeadline({ feature = 'trade log', tradeCount, ownerName } = {}) {
  if (tradeCount) return `Viewing 3 of ${tradeCount} Trades`;
  if (ownerName) return `Unlock ${ownerName}'s Full Journal`;
  return `Unlock the Full ${feature === 'calendar' ? 'Calendar' : 'Trade Log'}`;
}

/** "Master" / "EA Safe" for a SIAC-eligible account, else null. */
export function riskBadgeLabel(account) {
  if (!account?.risk_eligible) return null;
  const track = normalizeRiskTrack(account.risk_track);
  if (!track) return null;
  return track === 'ea' ? 'EA Safe' : 'Master';
}

/** "Live · Standard USD · Broker" (the broker only when set). */
export function shareSubtitle(account) {
  const parts = [accountTypeLabel(account.account_type), pnlDenominationLabel(account.pnl_denomination)];
  if (account.broker) parts.push(account.broker);
  return parts.join(' · ');
}

/** Human-readable date span covered by daily PnL rows, e.g. "11 Nov 2026 – 13 Nov 2026". */
export function shareDateRange(daily) {
  const dates = (Array.isArray(daily) ? daily : [])
    .map((d) => String(d?.date || '').trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (dates.length === 0) return '';
  const first = dates[0];
  const last = dates[dates.length - 1];
  return first === last ? fmtDateShort(first) : `${fmtDateShort(first)} – ${fmtDateShort(last)}`;
}
