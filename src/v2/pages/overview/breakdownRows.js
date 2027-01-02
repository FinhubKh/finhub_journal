export const BREAKDOWN_KINDS = [
  { id: 'symbol', label: 'Pair' },
  { id: 'session', label: 'Session' },
  { id: 'direction', label: 'Direction' },
  { id: 'outcome', label: 'Outcome' },
];

/** Breakdown groups → list rows sorted by PnL, with `share` = abs PnL relative to the largest abs PnL. */
export function breakdownRows(groups) {
  const rows = (Array.isArray(groups) ? groups : []).map((g) => ({
    name: String(g?.name ?? ''),
    count: Number(g?.count) || 0,
    wr: Number(g?.wr) || 0,
    pnl: Number(g?.pnl) || 0,
  }));
  const maxAbsPnl = rows.reduce((max, r) => Math.max(max, Math.abs(r.pnl)), 0);
  return rows
    .map((r) => ({
      ...r,
      share: maxAbsPnl > 0 ? Math.abs(r.pnl) / maxAbsPnl : 0,
      lowWinRate: r.wr <= 10 && r.count >= 20,
    }))
    .sort((a, b) => b.pnl - a.pnl);
}
