import { getToken } from '../../api/auth';

/** GET /v1/market/positioning?kind=&market= (signed-in users only). */
export async function fetchPositioning(kind, market) {
  const token = getToken();
  const params = new URLSearchParams({ kind, market });
  const res = await fetch(`/v1/market/positioning?${params}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Could not load the data');
  return body;
}
