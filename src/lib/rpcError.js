/** Wording for failed Supabase REST / RPC calls, shared by every `src/api` module that uses it. */

/**
 * Message of a failed RPC from its raw body: PostgREST's JSON `message`, else the raw text.
 * Empty when there is no body, so callers fall back to their own wording.
 */
export function rpcErrorMessage(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === 'object' && body.message) return String(body.message);
  } catch {
    // Not JSON: the text is the message.
  }
  return raw;
}

/** An Error for a failed response. The body is read once, as text. */
export async function responseError(res) {
  const text = await res.text().catch(() => '');
  return new Error(rpcErrorMessage(text));
}
