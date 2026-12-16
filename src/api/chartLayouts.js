import { SUPABASE_URL, authHeaders, getToken, getUserId, authFetch } from './auth';
import { rpcErrorMessage } from '../lib/rpcError';

const TABLE = `${SUPABASE_URL}/rest/v1/chart_layouts`;

/** True when the table was never created (migration not run yet): callers then use localStorage only. */
function isMissingTable(res) {
  return res.status === 404;
}

/**
 * The saved layout for one symbol: { layout, savedAt } or null. Throws on errors other than a
 * missing table or missing sign-in (those return null).
 */
export async function fetchChartLayout(symbol) {
  const userId = getUserId();
  if (!userId) return null;
  const q = new URLSearchParams({ select: 'layout,updated_at', user_id: `eq.${userId}`, symbol: `eq.${symbol}`, limit: '1' });
  const res = await authFetch(`${TABLE}?${q}`, { headers: authHeaders(getToken()) });
  if (isMissingTable(res)) return null;
  if (!res.ok) throw new Error(`Could not load chart layout (${res.status})`);
  const rows = await res.json();
  const row = rows?.[0];
  return row ? { layout: row.layout, savedAt: Date.parse(row.updated_at) || 0 } : null;
}

/** Upsert one symbol's layout. Returns false (never throws) when the table is missing. */
export async function saveChartLayout(symbol, layout, savedAt = Date.now(), { keepalive = false } = {}) {
  const userId = getUserId();
  if (!userId) return false;
  const res = await authFetch(`${TABLE}?on_conflict=user_id,symbol`, {
    method: 'POST',
    keepalive,
    headers: { ...authHeaders(getToken()), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, symbol, layout, updated_at: new Date(savedAt).toISOString() }),
  });
  if (isMissingTable(res)) return false;
  if (!res.ok) {
    // A plan limit (saved-drawing symbols, indicators per chart) is a 400 whose body names it.
    const body = await res.text().catch(() => '');
    const limit = /plan_limit:(chart_layouts|chart_indicators)/.exec(body);
    if (limit) {
      throw Object.assign(new Error(rpcErrorMessage(body) || 'Plan limit reached'), { planLimit: limit[1] });
    }
    throw new Error(`Could not save chart layout (${res.status})`);
  }
  return true;
}
