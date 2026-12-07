import { SUPABASE_URL, authFetch, authHeaders, getToken } from '../../../api/auth';

/** get_my_share_card. kind: 'position' (tradeId) | 'day' | 'month' (accountId + date). */
export async function fetchShareCard({ kind, accountId = null, date = null, tradeId = null }) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/get_my_share_card`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ p_kind: kind, p_account_id: accountId, p_date: date, p_trade_id: tradeId }),
  });
  if (!res.ok) throw new Error("Couldn't load this card");
  return res.json();
}
