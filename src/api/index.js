import { SUPABASE_URL, authHeaders, getToken, getUserId, authFetch } from './auth';
import { deleteAllTradeImages } from './tradeImages';
import { limitErrorMessage } from '../lib/limits';
import { isMissingRpcError, rpcErrorMessage } from '../lib/rpcError';

/** Columns used across journal UI — avoid select=*. */
export const TRADE_SELECT = [
  'id',
  'user_id',
  'created_at',
  'date',
  'result',
  'r_value',
  'pnl_usd',
  'notes',
  'session',
  'account',
  'account_id',
  'source',
  'ticket',
  'symbol',
  'direction',
  'entry_price',
  'exit_price',
  'lot_size',
  'open_time',
  'close_time',
].join(',');

export const TRADING_ACCOUNT_SELECT = [
  'id',
  'user_id',
  'name',
  'slug',
  'account_type',
  'platform',
  'broker',
  'starting_balance',
  'color',
  'is_default',
  'connection_status',
  'pnl_denomination',
  'is_public',
  'share_token',
  'published_at',
  'risk_track',
  'risk_eligible',
  'risk_failed_rules',
  'risk_metrics',
  'risk_checked_at',
  'created_at',
].join(',');

const TRADE_PAGE_SIZE = 1000;

export async function insertTrade(trade) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trades`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify({ ...trade, user_id: getUserId() }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

/** Insert many trades for the signed-in user in one request. */
export async function insertTrades(trades) {
  const uid = getUserId();
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trades`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), Prefer: 'return=minimal' },
    body: JSON.stringify(trades.map((t) => ({ ...t, user_id: uid }))),
  });
  if (!res.ok) throw new Error(await res.text());
}

// ── TRADING ACCOUNTS ──
export async function fetchTradingAccounts() {
  const uid = getUserId();
  // Scope to the signed-in user (owners use their own RLS policy).
  const res = await authFetch(
    `${SUPABASE_URL}/rest/v1/trading_accounts?select=${TRADING_ACCOUNT_SELECT}&user_id=eq.${uid}&order=is_default.desc,created_at.asc`,
    { headers: authHeaders(getToken()) },
  );
  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error(await res.text());
  }
  return res.json();
}

export async function insertTradingAccount(account) {
  // Per-user cap is enforced by a DB trigger (admin-configurable).
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trading_accounts`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify({ ...account, user_id: getUserId() }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(limitErrorMessage(text) || text);
  }
  return res.json();
}

/** Recompute persisted Master / EA eligibility for one or more accounts. */
export async function refreshAccountRiskEligibility(accountIds) {
  const ids = (accountIds || []).filter(Boolean);
  if (!ids.length) return;
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/refresh_account_risk_eligibility`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ p_account_ids: ids }),
  });
  if (!res.ok) throw new Error(await res.text());
}

export async function updateTradingAccount(id, fields) {
  // Computed by refresh_account_risk_eligibility — never accept client writes.
  const {
    risk_eligible: _re,
    risk_failed_rules: _rfr,
    risk_metrics: _rm,
    risk_checked_at: _rca,
    ...safeFields
  } = fields || {};
  const res = await authFetch(
    `${SUPABASE_URL}/rest/v1/trading_accounts?id=eq.${id}&user_id=eq.${getUserId()}`,
    {
      method: 'PATCH',
      headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
      body: JSON.stringify(safeFields),
    },
  );
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteTradingAccount(accountOrId) {
  const id = typeof accountOrId === 'object' ? accountOrId.id : accountOrId;
  const name = typeof accountOrId === 'object' ? accountOrId.name?.trim() : null;
  const uid = getUserId();

  const delById = await authFetch(
    `${SUPABASE_URL}/rest/v1/trades?account_id=eq.${id}&user_id=eq.${uid}`,
    {
      method: 'DELETE',
      headers: authHeaders(getToken()),
    },
  );
  if (!delById.ok) throw new Error(await delById.text());

  if (name) {
    const delByName = await authFetch(
      `${SUPABASE_URL}/rest/v1/trades?account=eq.${encodeURIComponent(name)}&user_id=eq.${uid}`,
      { method: 'DELETE', headers: authHeaders(getToken()) },
    );
    if (!delByName.ok) throw new Error(await delByName.text());
  }

  const res = await authFetch(
    `${SUPABASE_URL}/rest/v1/trading_accounts?id=eq.${id}&user_id=eq.${uid}`,
    {
      method: 'DELETE',
      headers: authHeaders(getToken()),
    },
  );
  if (!res.ok) throw new Error(await res.text());
}

async function fetchPaginated(urlStr, pageSize = TRADE_PAGE_SIZE) {
  const out = [];
  let from = 0;
  for (;;) {
    const to = from + pageSize - 1;
    const res = await authFetch(urlStr, {
      headers: {
        ...authHeaders(getToken()),
        Range: `${from}-${to}`,
      },
    });
    if (!res.ok) {
      if (res.status === 404) return [];
      throw new Error(await res.text());
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    out.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return out;
}

/**
 * When switching Cent ↔ USD, rescale stored trade PnL so amounts keep matching
 * what MT5 shows (cent units ↔ dollar units = ×100 / ÷100).
 * One SQL statement so daily-stats refresh cannot race itself.
 */
export async function recalculateTradesForDenomination(account, oldDenom, newDenom) {
  const from = oldDenom === 'cent' ? 'cent' : 'usd';
  const to = newDenom === 'cent' ? 'cent' : 'usd';
  if (from === to) return 0;
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/rescale_account_pnl`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({
      p_account_id: account.id,
      p_from: from,
      p_to: to,
    }),
  });
  if (!res.ok) {
    let msg = res.statusText || 'Could not rescale trades.';
    try {
      const body = await res.json();
      msg = body?.message || body?.hint || JSON.stringify(body);
    } catch {
      /* keep status text */
    }
    throw new Error(msg);
  }
  const count = await res.json();
  return Number(count) || 0;
}

/**
 * Change an account's currency ('usd' | 'cent') in one transaction: rescale its trades' PnL
 * (×100 / ÷100) and save pnl_denomination together (change_account_currency RPC). Returns the
 * number of trades adjusted (0 when the account already has that currency), or null when the
 * RPC is not deployed yet, so the caller can fall back to recalculateTradesForDenomination.
 */
export async function changeAccountCurrency(accountId, to) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/change_account_currency`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ p_account_id: accountId, p_to: to === 'cent' ? 'cent' : 'usd' }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    if (isMissingRpcError(res.status, text)) return null;
    throw new Error(rpcErrorMessage(text) || res.statusText || 'Could not change the account currency.');
  }
  return Number(await res.json()) || 0;
}

export async function fetchAllTrades() {
  const uid = getUserId();
  return fetchPaginated(
    `${SUPABASE_URL}/rest/v1/trades?select=${TRADE_SELECT}&user_id=eq.${uid}&order=date.desc,created_at.desc`,
  );
}

// ── DAILY PNL ──
export async function fetchDailyPnlByYear(year) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  return fetchPaginated(
    `${SUPABASE_URL}/rest/v1/daily_pnl?select=*&user_id=eq.${getUserId()}&date=gte.${from}&date=lte.${to}&order=date.asc`,
  );
}

export async function upsertDailyPnl({ date, pnl_usd, trade_count, notes }) {
  const res = await authFetch(
    `${SUPABASE_URL}/rest/v1/daily_pnl?on_conflict=user_id,date`,
    {
      method: 'POST',
      headers: { ...authHeaders(getToken()), Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        user_id: getUserId(),
        date,
        pnl_usd,
        trade_count: trade_count != null ? Number(trade_count) : null,
        notes: notes?.trim() || null,
      }),
    },
  );
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteDailyPnl(date) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/daily_pnl?date=eq.${date}`, {
    method: 'DELETE',
    headers: authHeaders(getToken()),
  });
  if (!res.ok) throw new Error(await res.text());
}

export async function deleteTrade(id) {
  try {
    await deleteAllTradeImages(id);
  } catch {
    // ignore if images table/storage not set up yet
  }
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trades?id=eq.${id}`, {
    method: 'DELETE',
    headers: authHeaders(getToken()),
  });
  if (!res.ok) throw new Error(await res.text());
}

export async function updateTradeAnnotation(id, fields) {
  const allowed = { r_value: fields.r_value, session: fields.session, notes: fields.notes };
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trades?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify(allowed),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// ── CHECKLIST STEPS ──
export async function fetchSteps() {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/checklist_steps?select=*&order=position.asc`, {
    headers: authHeaders(getToken()),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function insertStep(section, title, position) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/checklist_steps`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify({
      user_id: getUserId(),
      section,
      title,
      position,
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function updateStep(id, fields) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/checklist_steps?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify(fields),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function deleteStep(id) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/checklist_steps?id=eq.${id}`, {
    method: 'DELETE',
    headers: authHeaders(getToken()),
  });
  if (!res.ok) throw new Error(await res.text());
}

export * from './compounding';
export * from './share';
export * from './investorSync';
export * from './journal';
export * from './backtests';
