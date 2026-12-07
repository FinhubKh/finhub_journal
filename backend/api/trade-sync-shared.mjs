export function supabaseHeaders(serviceKey, extra = {}) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export function accountDenomination(matchedAccount) {
  return matchedAccount?.pnl_denomination === 'cent' ? 'cent' : 'usd';
}

/**
 * Map a UTC timestamp to the journal session buckets:
 * Asian 21:00–07:00, London 07:00–12:00, New York 12:00–21:00.
 */
export function sessionFromTime(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const hour = date.getUTCHours();
  if (hour >= 7 && hour < 12) return 'london';
  if (hour >= 12 && hour < 21) return 'ny';
  return 'asian';
}

export function resolvePnlUsd(trade, matchedAccount, source) {
  const isCentAccount = matchedAccount?.pnl_denomination === 'cent';
  const raw = trade.pnl_raw != null ? Number(trade.pnl_raw) : null;
  const fallback = trade.pnl_usd != null ? Number(trade.pnl_usd) : (trade.profit != null ? Number(trade.profit) : 0);
  const val = raw != null ? raw : fallback;

  if (isCentAccount && source === 'investor_bridge') {
    // Investor bridge sends USD dollars — store as cents (×100) for 1:1 cent display.
    return val * 100;
  }

  // EA / API sync already sends account units (cents for cent accounts, dollars for USD).
  return val;
}

/** R-multiple from stop distance; 0 when SL is missing. */
export function rMultiple(trade) {
  const explicit = Number(trade?.r_value);
  if (Number.isFinite(explicit) && Math.abs(explicit) > 0.01) {
    return Math.round(explicit * 100) / 100;
  }
  const entry = Number(trade?.entry_price);
  const exit = Number(trade?.exit_price);
  const sl = Number(trade?.sl_price ?? trade?.sl);
  const pnl = Number(trade?.pnl_usd ?? trade?.pnl_raw ?? 0);
  if (!(entry > 0) || !(sl > 0)) return 0;
  const risk = Math.abs(entry - sl);
  if (!(risk > 0)) return 0;
  const rr = Math.abs(exit - entry) / risk;
  return Math.round((pnl >= 0 ? rr : -rr) * 100) / 100;
}

export function tradesToRows(trades, userId, matchedAccount, source) {
  const accountLabel = matchedAccount.name;
  return trades.map((t) => {
    const pnl = resolvePnlUsd(t, matchedAccount, source);
    const session = t.session === 'asian' || t.session === 'london' || t.session === 'ny'
      ? t.session
      : sessionFromTime(t.open_time || t.close_time);
    const r = rMultiple({ ...t, pnl_usd: pnl });
    const row = {
      user_id: userId,
      source,
      ticket: t.ticket,
      symbol: t.symbol,
      direction: t.direction,
      entry_price: t.entry_price,
      exit_price: t.exit_price,
      lot_size: t.lot_size,
      pnl_usd: pnl,
      result: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'be',
      session,
      open_time: t.open_time,
      close_time: t.close_time,
      date: (t.close_time || t.open_time || new Date().toISOString()).slice(0, 10),
      account: accountLabel,
      account_id: matchedAccount.id,
    };
    // Skip r_value: 0 so a later sync does not wipe a backfilled / user-set R.
    if (Math.abs(r) > 0.01) row.r_value = r;
    return row;
  });
}

const CASHFLOW_OPS = new Set([
  'deposit', 'withdrawal', 'credit', 'bonus', 'charge', 'correction', 'interest', 'other',
]);

const DEAL_TYPE_TO_OP = {
  3: 'credit',
  4: 'charge',
  5: 'correction',
  6: 'bonus',
  12: 'interest',
};

export function cashflowOpType(item) {
  const explicit = String(item?.op_type || '').toLowerCase();
  if (CASHFLOW_OPS.has(explicit)) return explicit;
  const dealType = Number(item?.deal_type ?? item?.type);
  const amount = Number(item?.amount ?? item?.pnl_usd ?? item?.pnl_raw ?? item?.profit ?? 0);
  if (dealType === 2 || !Number.isFinite(dealType)) {
    return amount >= 0 ? 'deposit' : 'withdrawal';
  }
  return DEAL_TYPE_TO_OP[dealType] || 'other';
}

export function cashflowsToRows(cashflows, userId, matchedAccount, source) {
  if (!Array.isArray(cashflows)) return [];
  return cashflows.map((c) => {
    const amount = resolvePnlUsd(
      {
        pnl_raw: c.pnl_raw != null ? c.pnl_raw : c.amount,
        pnl_usd: c.amount ?? c.pnl_usd ?? c.profit,
      },
      matchedAccount,
      source,
    );
    const occurred = c.occurred_at || c.close_time || c.open_time || new Date().toISOString();
    return {
      user_id: userId,
      account_id: matchedAccount.id,
      ticket: c.ticket,
      op_type: cashflowOpType({ ...c, amount }),
      amount,
      comment: c.comment || c.notes || null,
      occurred_at: occurred,
      date: String(occurred).slice(0, 10),
      source,
    };
  }).filter((row) => row.ticket != null && Number.isFinite(Number(row.amount)) && Number(row.amount) !== 0);
}

const UPSERT_CHUNK = 200;

async function postUpsertRows({ supabaseUrl, serviceKey, table, rows }) {
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK);
    const res = await fetch(
      `${supabaseUrl}/rest/v1/${table}?on_conflict=account_id,ticket`,
      {
        method: 'POST',
        headers: supabaseHeaders(serviceKey, {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify(chunk),
      },
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `Failed to save ${table}`);
    }
  }
  return rows.length;
}

/** Rows per ingest_synced_trades call; each call rebuilds the account's stats once. */
const INGEST_CHUNK = 1000;

/**
 * Save trades through the ingest_synced_trades RPC (one statement per chunk, unchanged rows
 * skipped, one stats rebuild). Returns null when the RPC is not deployed yet (PGRST202), so the
 * caller can fall back to the plain upsert.
 */
async function ingestViaRpc({ supabaseUrl, serviceKey, accountId, rows }) {
  let written = 0;
  for (let i = 0; i < rows.length; i += INGEST_CHUNK) {
    const chunk = rows.slice(i, i + INGEST_CHUNK);
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/ingest_synced_trades`, {
      method: 'POST',
      headers: supabaseHeaders(serviceKey),
      body: JSON.stringify({ p_account_id: accountId, p_rows: chunk }),
    });
    if (!res.ok) {
      const text = await res.text();
      if (i === 0 && res.status === 404 && text.includes('PGRST202')) return null;
      throw new Error(text || 'Failed to save trades');
    }
    const body = await res.json();
    written += Number(body?.written) || 0;
  }
  return { received: rows.length, written };
}

/** Returns { received, written }; written is null on the fallback path (not reported). */
export async function upsertSyncedTrades({ trades, userId, matchedAccount, source, supabaseUrl, serviceKey }) {
  const rows = tradesToRows(trades, userId, matchedAccount, source);
  if (!rows.length) return { received: 0, written: 0 };

  const ingested = await ingestViaRpc({
    supabaseUrl, serviceKey, accountId: matchedAccount.id, rows,
  });
  if (ingested) return ingested;

  // Fallback until ingest_synced_trades is deployed.
  // PostgREST PGRST102: every object in a bulk upsert must have the same keys.
  // Keep r_value off the base payload so a 0 cannot wipe a stored R, then
  // write R in a second uniform batch for trades that actually have it.
  const withoutR = rows.map(({ r_value: _r, ...rest }) => rest);
  const withR = rows.filter((row) => row.r_value != null);
  await postUpsertRows({
    supabaseUrl, serviceKey, table: 'trades', rows: withoutR,
  });
  if (withR.length > 0) {
    await postUpsertRows({
      supabaseUrl, serviceKey, table: 'trades', rows: withR,
    });
  }
  return { received: rows.length, written: null };
}

/** Returns the number of cash-flow rows saved. */
export async function upsertSyncedCashflows({ cashflows, userId, matchedAccount, source, supabaseUrl, serviceKey }) {
  const rows = cashflowsToRows(cashflows, userId, matchedAccount, source);
  return postUpsertRows({
    supabaseUrl, serviceKey, table: 'account_cashflows', rows,
  });
}
