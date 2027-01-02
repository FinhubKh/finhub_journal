import { toUsdPnl } from '../../../lib/format.js';
import { portfolioBreakdownRows } from '../../../lib/portfolioBreakdown.js';

export const COMPARE_SORTS = [
  { id: 'usd', label: 'PnL' },
  { id: 'wr', label: 'Win rate' },
  { id: 'avg', label: 'Avg trade' },
  { id: 'tradeCount', label: 'Trades' },
];

/** Per-account rows in USD, so cent and standard accounts compare fairly. Best first. */
export function compareRows(journalAccounts, tradingAccounts, sort = 'usd') {
  const losses = new Map((journalAccounts || []).map((r) => [r.account_id, Number(r.losses) || 0]));
  const wins = new Map((journalAccounts || []).map((r) => [r.account_id, Number(r.wins) || 0]));
  const rows = portfolioBreakdownRows(journalAccounts, tradingAccounts).map((r) => {
    const usd = toUsdPnl(r.pnl, r.denomination);
    return { ...r, usd, avg: usd / r.tradeCount, wins: wins.get(r.account.id), losses: losses.get(r.account.id) };
  });
  const max = Math.max(0, ...rows.map((r) => Math.abs(r.usd)));
  return rows
    .map((r) => ({ ...r, share: max > 0 ? Math.abs(r.usd) / max : 0 }))
    .sort((a, b) => b[sort] - a[sort] || b.usd - a.usd);
}
