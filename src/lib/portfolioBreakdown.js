import { normalizePnlDenomination } from './accounts.js';

/**
 * Overview "By account" rows: one per journal row that matches a trading account and has
 * trades, best PnL first. The card only shows with more than one row.
 */
export function portfolioBreakdownRows(journalAccounts, tradingAccounts) {
  const byId = Object.fromEntries((tradingAccounts || []).map((a) => [a.id, a]));
  return (journalAccounts || [])
    .map((row) => {
      const account = byId[row.account_id];
      if (!account) return null;
      const tradeCount = Number(row.trade_count) || 0;
      if (tradeCount <= 0) return null;
      const wins = Number(row.wins) || 0;
      return {
        account,
        tradeCount,
        wr: Math.round((wins / tradeCount) * 100),
        pnl: Number(row.total_pnl) || 0,
        denomination: normalizePnlDenomination(account.pnl_denomination),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.pnl - a.pnl);
}
