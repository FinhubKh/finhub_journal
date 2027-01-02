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

export const EMAIL_CONFIRMED_NOTICE = Object.freeze({ kind: 'success', message: 'Email confirmed, please sign in.' });
export const BAD_LINK_NOTICE = Object.freeze({
  kind: 'error',
  message: 'This link has expired or was already used. Request a new link, or sign in.',
});

/**
 * Auth callbacks that must not start a session: returns the notice to show and a URL without
 * the tokens, or null when the hash is unrelated or is a recovery/invite callback.
 * A signup hash is never accepted, because anyone can craft a link carrying their own tokens.
 */
export function authCallbackFromUrl({ pathname = '/', search = '', hash = '' }) {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw || sessionTokensFromHash(raw)) return null;
  const params = new URLSearchParams(raw);
  if (params.has('access_token')) {
    if (params.get('type') === 'signup') return { notice: EMAIL_CONFIRMED_NOTICE, url: '/login' };
    return { notice: null, url: `${pathname}${search}` };
  }
  if (params.has('error_code') || (params.has('error') && params.has('error_description'))) {
    return { notice: BAD_LINK_NOTICE, url: '/login' };
  }
  return null;
}
