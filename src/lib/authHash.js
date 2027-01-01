const HASH_SESSION_TYPES = new Set(['recovery', 'invite']);

/** Tokens from a Supabase recovery/invite redirect. Other hash grants are ignored. */
export function sessionTokensFromHash(hash) {
  if (!hash) return null;
  const raw = String(hash).startsWith('#') ? String(hash).slice(1) : String(hash);
  if (!raw.includes('access_token')) return null;
  const params = new URLSearchParams(raw);
  const type = params.get('type');
  if (!HASH_SESSION_TYPES.has(type)) return null;
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken: params.get('refresh_token'),
    type,
  };
}
