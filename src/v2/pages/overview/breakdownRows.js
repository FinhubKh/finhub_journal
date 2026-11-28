export const BREAKDOWN_KINDS = [
  { id: 'symbol', label: 'Pair' },
  { id: 'session', label: 'Session' },
  { id: 'direction', label: 'Direction' },
  { id: 'outcome', label: 'Outcome' },
];

/** Breakdown groups → list rows sorted by PnL, with `share` = trade count relative to the busiest group. */
export function breakdownRows(groups) {
  const rows = (Array.isArray(groups) ? groups : []).map((g) => ({
    name: String(g?.name ?? ''),
    count: Number(g?.count) || 0,
    wr: Number(g?.wr) || 0,
    pnl: Number(g?.pnl) || 0,
  }));
  const maxCount = rows.reduce((max, r) => Math.max(max, r.count), 0);
  return rows
    .map((r) => ({ ...r, share: maxCount > 0 ? r.count / maxCount : 0 }))
    .sort((a, b) => b.pnl - a.pnl);
}
