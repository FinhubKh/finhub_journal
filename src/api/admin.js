import { SUPABASE_URL, authFetch, authHeaders, getToken } from './auth';
import { responseError } from '../lib/rpcError';

async function rpc(name, body = {}) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await responseError(res);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/** Fetch every row from a PostgREST table (pages past max_rows). */
async function restGetAll(pathWithQuery) {
  const pageSize = 1000;
  const out = [];
  let from = 0;

  for (;;) {
    const to = from + pageSize - 1;
    const res = await authFetch(`${SUPABASE_URL}/rest/v1/${pathWithQuery}`, {
      headers: {
        ...authHeaders(getToken()),
        Range: `${from}-${to}`,
        Prefer: 'count=exact',
      },
    });
    if (!res.ok) throw await responseError(res);
    const chunk = await res.json();
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    out.push(...chunk);
    if (chunk.length < pageSize) break;
    from += pageSize;
  }

  return out;
}

export async function adminPlatformStats() {
  return rpc('admin_platform_stats');
}

export async function adminListUsers() {
  return rpc('admin_list_users');
}

export async function adminDeleteUser(userId) {
  return rpc('admin_delete_user', { target_user_id: userId });
}

export async function adminFetchTradingAccounts() {
  return restGetAll(
    'trading_accounts?select=id,user_id,name,account_type,broker,pnl_denomination,is_default,is_public,connection_status,starting_balance,risk_track,risk_eligible,created_at&order=created_at.desc',
  );
}

export async function adminDeleteTradingAccount(id) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trading_accounts?id=eq.${id}`, {
    method: 'DELETE',
    headers: authHeaders(getToken()),
  });
  if (!res.ok) throw await responseError(res);
}

export async function adminFetchTeams() {
  return restGetAll(
    'teams?select=id,name,tag,created_by,created_at&order=created_at.desc',
  );
}

export async function adminDeleteTeam(id) {
  // select=id: the returned rows may only name readable columns (invite_code is not one).
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/teams?id=eq.${id}&select=id`, {
    method: 'DELETE',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
  });
  if (!res.ok) throw await responseError(res);
  const data = await res.json();
  if (data.length === 0) {
    throw new Error('Team could not be deleted (RLS blocked it). Please run the updated SQL policies in Supabase.');
  }
}

export async function adminGetUserDetail(userId) {
  return rpc('admin_get_user_detail', { target_user_id: userId });
}

export async function adminGetAccountDetail(accountId) {
  return rpc('admin_get_account_detail', { target_account_id: accountId });
}

export { adminFetchAppLimits, adminUpdateAppLimits, adminSetUserLimits } from './limits';

/** { user_id, plan_key, current_period_end } for every user (no row = basic). */
export async function adminListUserPlans() {
  return rpc('admin_list_user_plans');
}

/** Set a user's plan by hand. periodEnd: ISO string, or null for no end date. */
export async function adminSetUserPlan(userId, planKey, periodEnd = null) {
  return rpc('admin_set_user_plan', { target_user_id: userId, new_plan_key: planKey, period_end: periodEnd });
}
