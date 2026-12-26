/** Wording for failed Supabase REST / RPC calls, shared by every `src/api` module that uses it. */

/**
 * Message of a failed RPC/REST call from its raw body: PostgREST/API JSON
 * `message`, `error`, `hint`, or `details`, else the raw text.
 * Empty when there is no body, so callers fall back to their own wording.
 */
export function rpcErrorMessage(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === 'object') {
      const msg = body.message || body.error || body.hint || body.details;
      if (msg) return String(msg);
    }
  } catch {
    // Not JSON: the text is the message.
  }
  return raw;
}

/** An Error for a failed response. The body is read once, as text. */
export async function responseError(res, fallback = '') {
  const text = await res.text().catch(() => '');
  return new Error(rpcErrorMessage(text) || fallback);
}

/**
 * Parse a JSON response body and throw a readable Error on non-2xx status.
 * Unlike `responseError`, non-JSON error bodies (e.g. HTML 502 pages) fall back
 * to `fallback` or `Request failed (<status>)` instead of surfacing raw markup.
 */
export async function parseJsonResponse(res, fallback) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg =
      (body && typeof body === 'object' && (body.error || body.message || body.hint || body.details))
      || fallback
      || `Request failed (${res.status})`;
    throw new Error(String(msg));
  }
  return body;
}

/**
 * Whether a failed RPC means the function is not deployed: PostgREST's PGRST202 ("Could not find
 * the function ... in the schema cache"). Lets the app ship before its migration and fall back
 * to the old calls. A function that raises no_data_found is a 404 too, so the status alone is not
 * enough.
 */
export function isMissingRpcError(status, text) {
  let body = null;
  try {
    body = JSON.parse(String(text ?? ''));
  } catch {
    return false;
  }
  if (!body || typeof body !== 'object') return false;
  if (body.code === 'PGRST202') return true;
  return status === 404 && !body.code && /could not find the .*function/i.test(String(body.message || ''));
}
