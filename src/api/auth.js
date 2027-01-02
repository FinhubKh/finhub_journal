/**
 * nXuu — auth.js
 * Supabase auth (REST) + session singleton with a tiny pub/sub so
 * React can subscribe to session changes via useSyncExternalStore.
 */

import { SUPABASE_URL, SUPABASE_ANON_KEY, isConfigured } from './env';
import { storageGet, storageRemove, storageSet } from '../lib/storage';

export { SUPABASE_URL, SUPABASE_ANON_KEY, isConfigured };

export function authHeaders(token) {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
  };
}

let _session = null;
let _refreshPromise = null;
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => fn());
}

export function subscribeAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function normalizeSession(data, prev = null) {
  if (!data?.access_token) return null;
  const expiresIn = Number(data.expires_in);
  const expiresAt =
    data.expires_at ||
    (Number.isFinite(expiresIn)
      ? Math.floor(Date.now() / 1000) + expiresIn
      : prev?.expires_at || null);

  return {
    ...prev,
    ...data,
    access_token: data.access_token,
    refresh_token: data.refresh_token || prev?.refresh_token || null,
    user: data.user || prev?.user || null,
    expires_at: expiresAt,
  };
}

/** Active session in sessionStorage; remembered sessions also mirror to localStorage (no separate refresh blob). */
function persistSession() {
  if (!_session) {
    storageRemove('session', 'nxuu_session');
    if (!_rememberPreferred && !readRememberPreferred()) {
      storageRemove('local', 'nxuu_session');
    }
    return;
  }
  const raw = JSON.stringify(_session);
  storageSet('session', 'nxuu_session', raw);
  if (_rememberPreferred || readRememberPreferred()) {
    storageSet('local', 'nxuu_session', raw);
  }
}

function clearSessionStorage() {
  storageRemove('local', 'nxuu_session');
  storageRemove('session', 'nxuu_session');
}

export function getSession() { return _session; }
export function getToken() { return _session?.access_token || SUPABASE_ANON_KEY; }
export function getUserId() { return _session?.user?.id || null; }
export function getUserEmail() { return _session?.user?.email || ''; }
export function getUserDisplayName() { return _session?.user?.user_metadata?.display_name || ''; }

let _rememberPreferred = false;

function readRememberPreferred() {
  try {
    return Boolean(JSON.parse(storageGet('local', 'nxuu_remember') || 'null')?.email);
  } catch {
    return false;
  }
}

function secondsUntilExpiry() {
  if (!_session?.expires_at) return null;
  return _session.expires_at - Math.floor(Date.now() / 1000);
}

/**
 * Copy the display name to the user's profiles row (the share card, leaderboard and admin read it
 * from there). An UPDATE, not an upsert: users may update their own row but have no INSERT policy,
 * so an upsert is rejected by row-level security. fetch does not throw on HTTP errors, so the
 * status is checked here instead of being swallowed.
 */
export async function syncProfileDisplayName(userId, name) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify({ display_name: name }),
  });
  if (!res.ok) throw new Error(`profiles update failed (${res.status})`);
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('profiles row not found for this user');
}

export async function updateUserDisplayName(name) {
  await ensureFreshSession();
  const userId = getUserId();
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ data: { display_name: name } }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.msg || data.error_description || 'Could not update display name.');
  }
  const updated = await res.json();
  if (_session && updated?.user_metadata) {
    _session = { ..._session, user: { ..._session.user, user_metadata: updated.user_metadata } };
    persistSession();
    notify();
  }

  if (userId) {
    try {
      await syncProfileDisplayName(userId, name);
    } catch (e) {
      console.warn('Could not sync display_name to profiles table:', e);
      // Surface it: otherwise Settings says "Saved!" while share cards and the leaderboard keep the old name.
      throw new Error('Name saved, but it could not be updated on share cards and the leaderboard. Please try again.');
    }
  }

  return updated;
}

/**
 * `displayName` goes into auth metadata (`display_name`, read by
 * getUserDisplayName). When the account is signed in straight away the
 * `profiles` row gets it too; with email confirmation on, only the metadata
 * is set here.
 */
export async function signUp(email, password, displayName = '', turnstileToken = '') {
  const name = String(displayName || '').trim();
  const res = await fetch('/v1/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      display_name: name || undefined,
      turnstile_token: turnstileToken,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.error_code || data.msg) {
    throw new Error(data.error || data.error_description || data.msg || data.error?.message || 'Sign up failed');
  }
  if (data.access_token) {
    clearSessionStorage();
    _rememberPreferred = false;
    _session = normalizeSession(data);
    persistSession();
    notify();
    if (name) {
      try {
        await updateUserDisplayName(name);
      } catch (e) {
        console.warn('Could not save display name after sign up:', e);
      }
    }
  }
  return data;
}

export async function signIn(email, password, remember = false, turnstileToken = '') {
  const res = await fetch('/v1/auth/signin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, turnstile_token: turnstileToken }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.error_code || data.msg || !data.access_token) {
    throw new Error(data.error || data.error_description || data.msg || 'Invalid email or password.');
  }
  clearSessionStorage();
  _rememberPreferred = Boolean(remember);
  _session = normalizeSession(data);
  if (remember) {
    storageSet('local', 'nxuu_remember', JSON.stringify({ email }));
  } else {
    storageRemove('local', 'nxuu_remember');
    storageRemove('local', 'nxuu_session');
  }
  persistSession();
  notify();
  return _session;
}

// "Remember Me" stores email only (for prefilling). Session lives in localStorage when remembered.
export function getRemembered() {
  try {
    const rem = JSON.parse(storageGet('local', 'nxuu_remember') || 'null');
    if (!rem?.email) return null;
    return { email: rem.email };
  } catch (e) { return null; }
}

export function clearRemembered() {
  storageRemove('local', 'nxuu_remember');
  storageRemove('local', 'nxuu_session');
  _rememberPreferred = false;
}

const NETWORK_ERROR_MSG = 'Could not reach the server. Check your connection and try again.';
const LINK_EXPIRED_MSG = 'Your reset session has expired. Cancel and request a new link.';

function passwordUpdateError(status, data) {
  const code = data.error_code || data.code;
  const detail = data.msg || data.error_description || data.message;
  if (code === 'same_password') return 'Choose a password different from your old one.';
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (status >= 500) return 'Could not update your password. Please try again shortly.';
  if (status === 401 || status === 403 || code === 'session_not_found' || code === 'session_expired') return LINK_EXPIRED_MSG;
  return (typeof detail === 'string' && detail) || 'Could not update your password. Please try again.';
}

/** Sets a new password for the signed-in user and ends the recovery/invite step. */
export async function updatePassword(password) {
  try {
    await ensureFreshSession();
  } catch (e) {
    if (!isDefiniteRefreshRejection(e)) throw new Error('Could not update your password right now. Check your connection and try again.');
    throw new Error(LINK_EXPIRED_MSG);
  }
  if (!_session?.access_token) throw new Error(LINK_EXPIRED_MSG);
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: authHeaders(getToken()),
      body: JSON.stringify({ password }),
    });
  } catch {
    throw new Error(NETWORK_ERROR_MSG);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) || {};
    throw new Error(passwordUpdateError(res.status, data));
  }
  if (_session) {
    _session = { ..._session };
    delete _session.password_setup;
    persistSession();
    notify();
  }
}

function refreshError(message, rejected) {
  const err = new Error(message);
  err.rejected = rejected;
  return err;
}

/** True only when the refresh token is missing or the auth server refused it. */
function isDefiniteRefreshRejection(err) {
  return err?.rejected === true;
}

export async function refreshSession() {
  if (!_session?.refresh_token) throw refreshError('No refresh token', true);

  // Deduplicate concurrent refreshes (many API calls can 401 at once).
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = (async () => {
    const res = await fetch('/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: _session.refresh_token }),
    });
    const data = (await res.json().catch(() => ({}))) || {};
    if (!res.ok || !data.access_token) {
      const detail = data.error || data.msg || data.error_description;
      // A 4xx without a JSON error comes from a proxy or firewall, so it proves nothing.
      const rejected = [400, 401, 403].includes(res.status) && Boolean(detail);
      throw refreshError(detail || 'Refresh failed', rejected);
    }
    _session = normalizeSession(data, _session);
    persistSession();
    notify();
    return _session;
  })();

  try {
    return await _refreshPromise;
  } finally {
    _refreshPromise = null;
  }
}

/** Refresh if access token is missing expiry info, expired, or about to expire. */
export async function ensureFreshSession({ force = false } = {}) {
  if (!_session?.access_token) return null;
  const left = secondsUntilExpiry();
  if (!force && left != null && left > 60) return _session;
  if (!_session.refresh_token) throw refreshError('Session expired', true);
  return refreshSession();
}

function mergeAuthHeader(options, token) {
  const headers = { ...(options.headers || {}) };
  headers.Authorization = `Bearer ${token}`;
  if (!headers.apikey && !headers.Apikey) headers.apikey = SUPABASE_ANON_KEY;
  return { ...options, headers };
}

async function looksLikeJwtExpired(res) {
  if (res.status !== 401) return false;
  try {
    const data = await res.clone().json();
    const msg = String(data?.message || data?.msg || data?.error_description || '');
    return data?.code === 'PGRST303' || /jwt expired|invalid jwt|token.*expired/i.test(msg);
  } catch {
    return false;
  }
}

export async function authFetch(url, options = {}) {
  try {
    await ensureFreshSession();
  } catch {
    /* continue; request may still work or surface auth error */
  }

  let res = await fetch(url, mergeAuthHeader(options, getToken()));

  if ((await looksLikeJwtExpired(res)) && _session?.refresh_token) {
    let refreshed = false;
    try {
      await refreshSession();
      refreshed = true;
    } catch (e) {
      if (isDefiniteRefreshRejection(e)) await forceSignOutLocal();
    }
    if (refreshed) res = await fetch(url, mergeAuthHeader(options, getToken()));
  }

  return res;
}

async function forceSignOutLocal() {
  _session = null;
  clearSessionStorage();
  notify();
}

export async function signOut() {
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: 'POST', headers: authHeaders(getToken()) });
  } catch (e) { /* ignore */ }
  await forceSignOutLocal();
}

export function restoreSession() {
  try {
    const raw = storageGet('session', 'nxuu_session') || storageGet('local', 'nxuu_session');
    if (!raw) return false;
    const s = JSON.parse(raw);
    if (!s?.access_token || !s?.user?.id || !s?.user?.email) {
      clearSessionStorage();
      return false;
    }
    _rememberPreferred = readRememberPreferred();
    _session = normalizeSession(s);
    persistSession();
    notify();
    return true;
  } catch (e) {
    clearSessionStorage();
    return false;
  }
}

/** Restore session then refresh token if it already expired while the tab was open. */
export async function restoreSessionAndRefresh() {
  const ok = restoreSession();
  if (!ok) return false;
  try {
    const left = secondsUntilExpiry();
    await ensureFreshSession({ force: left == null || left <= 0 });
    return !!_session;
  } catch (e) {
    // Offline, rate limited or a server error: stay signed in and retry on the next request.
    if (!isDefiniteRefreshRejection(e)) return !!_session;
    await forceSignOutLocal();
    return false;
  }
}

/** `passwordSetup` ('recovery' | 'invite') is stored with the session, so it survives a reload. */
export async function setSessionFromTokens(accessToken, refreshToken, { passwordSetup } = {}) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error('Could not verify token');
  const user = await res.json();
  if (!user?.id) throw new Error('Invalid user from token');
  _session = normalizeSession({
    access_token: accessToken,
    refresh_token: refreshToken,
    user,
    expires_in: 3600,
    ...(passwordSetup ? { password_setup: passwordSetup } : {}),
  });
  storageRemove('local', 'nxuu_session');
  persistSession();
  notify();
}

export function signInWithGoogle(redirectPath = '/login') {
  if (!isConfigured()) throw new Error('Add your Supabase keys first.');
  const redirectTo = `${window.location.origin}${redirectPath}`;
  const params = new URLSearchParams({
    provider: 'google',
    redirect_to: redirectTo,
  });
  window.location.assign(`${SUPABASE_URL}/auth/v1/authorize?${params}`);
}

export async function requestPasswordReset(email, turnstileToken = '') {
  const res = await fetch('/v1/auth/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, turnstile_token: turnstileToken }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || data.msg || data.error_description || 'Could not send reset email.');
  }
}
