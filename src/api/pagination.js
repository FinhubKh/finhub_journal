import { authFetch, authHeaders, getToken } from './auth';
import { responseError } from '../lib/rpcError';

/**
 * Fetch every row from a PostgREST collection endpoint using Range headers,
 * paging past Supabase's max_rows cap (default 1000).
 */
export async function fetchAllPages(
  url,
  {
    pageSize = 1000,
    headers = {},
    allow404 = true,
    errorFallback = '',
    fetchImpl = authFetch,
    getHeaders = () => authHeaders(getToken()),
  } = {},
) {
  const out = [];
  let from = 0;

  for (;;) {
    const to = from + pageSize - 1;
    const res = await fetchImpl(url, {
      headers: {
        ...getHeaders(),
        ...headers,
        Range: `${from}-${to}`,
      },
    });
    if (!res.ok) {
      if (res.status === 416) break;
      if (allow404 && res.status === 404) return [];
      throw await responseError(res, errorFallback);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    out.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return out;
}
