import { SUPABASE_URL, authFetch, authHeaders, getToken } from './auth';
import { responseError } from '../lib/rpcError';

/** The signed-in user's plan, features and limits (`my_entitlements()`). */
export async function fetchMyEntitlements() {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/my_entitlements`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!res.ok) throw await responseError(res);
  return res.json();
}
