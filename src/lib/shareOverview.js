/** Best / worst closed-trade PnL from a trade list (share page may be capped). */
export function tradeExtremesFromTrades(trades) {
  let bestTrade = 0;
  let worstTrade = 0;
  for (const t of trades || []) {
    const pnl = Number(t?.pnl_usd) || 0;
    if (pnl > bestTrade) bestTrade = pnl;
    if (pnl < worstTrade) worstTrade = pnl;
  }
  return { bestTrade, worstTrade };
}

function bump(map, key, pnl, isWin) {
  const name = String(key || '').trim() || '—';
  const row = map.get(name) || { name, count: 0, wins: 0, pnl: 0 };
  row.count += 1;
  row.pnl += pnl;
  if (isWin) row.wins += 1;
  map.set(name, row);
}

function finalize(map) {
  return [...map.values()]
    .map((r) => ({
      name: r.name,
      count: r.count,
      pnl: Math.round(r.pnl * 100) / 100,
      wr: r.count > 0 ? Math.round((r.wins / r.count) * 100) : 0,
    }))
    .sort((a, b) => b.pnl - a.pnl);
}

/**
 * Client-side breakdown for the shared account overview.
 * Shape matches journal bundle: { symbol, session, direction, outcome }.
 */
export function breakdownFromTrades(trades) {
  const symbol = new Map();
  const session = new Map();
  const direction = new Map();
  const outcome = new Map();

  for (const t of trades || []) {
    const pnl = Number(t?.pnl_usd) || 0;
    const result = String(t?.result || '').toLowerCase();
    const isWin = result === 'win' || pnl > 0;
    bump(symbol, t?.symbol, pnl, isWin);
    bump(session, t?.session, pnl, isWin);
    bump(direction, t?.direction, pnl, isWin);
    bump(outcome, result || (pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'be'), pnl, isWin);
  }

  return {
    symbol: finalize(symbol),
    session: finalize(session),
    direction: finalize(direction),
    outcome: finalize(outcome),
  };
}
