import { SUPABASE_URL, authHeaders, getToken } from './auth';

/** The plans table (readable by anyone, signed in or not). Throws on failure; the page falls back to its defaults. */
export async function fetchPlans() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/plans?select=*&order=sort_order`, { headers: authHeaders(getToken()) });
  if (!res.ok) throw new Error(`plans ${res.status}`);
  return res.json();
}
