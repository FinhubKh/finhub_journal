import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER = { id: 'u1', email: 'a@b.c' };
const res = (status, body) => new Response(JSON.stringify(body), { status });
const now = () => Math.floor(Date.now() / 1000);

function memory() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

async function load() {
  vi.resetModules();
  return import('./auth');
}

function store(extra = {}) {
  window.sessionStorage.setItem('nxuu_session', JSON.stringify({
    access_token: 'old', refresh_token: 'rt', user: USER, expires_at: now() - 10, ...extra,
  }));
}

const stored = () => JSON.parse(window.sessionStorage.getItem('nxuu_session') || 'null');

beforeEach(() => vi.stubGlobal('window', { sessionStorage: memory(), localStorage: memory() }));
afterEach(() => vi.unstubAllGlobals());

const TRANSIENT = [
  ['network error', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['429', async () => res(429, { error: 'slow down' })],
  ['500', async () => res(500, { error: 'boom' })],
  ['503', async () => res(503, { error: 'down' })],
  ['403 html', async () => new Response('<html>blocked</html>', { status: 403 })],
  ['200 without token', async () => res(200, {})],
];

describe('refresh failures', () => {
  it.each(TRANSIENT)('keeps the restored session on %s', async (_n, fail) => {
    store();
    vi.stubGlobal('fetch', vi.fn(fail));
    const auth = await load();
    expect(await auth.restoreSessionAndRefresh()).toBe(true);
    expect(auth.getSession().refresh_token).toBe('rt');
    expect(stored().refresh_token).toBe('rt');
  });

  it.each([400, 401, 403])('signs out when refresh is rejected with %i', async (status) => {
    store();
    vi.stubGlobal('fetch', vi.fn(async () => res(status, { error: 'Invalid Refresh Token' })));
    const auth = await load();
    expect(await auth.restoreSessionAndRefresh()).toBe(false);
    expect(stored()).toBeNull();
  });

  it('signs out an expired session that has no refresh token', async () => {
    store({ refresh_token: null });
    const auth = await load();
    expect(await auth.restoreSessionAndRefresh()).toBe(false);
  });

  function jwtExpiredThen(onRefresh, onRetry) {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === '/v1/auth/refresh') return onRefresh();
      calls += 1;
      return calls === 1 ? res(401, { message: 'JWT expired' }) : onRetry();
    }));
  }

  it.each(TRANSIENT)('authFetch keeps the session on %s', async (_n, fail) => {
    store({ expires_at: now() + 3600 });
    jwtExpiredThen(fail);
    const auth = await load();
    auth.restoreSession();
    expect((await auth.authFetch('/x')).status).toBe(401);
    expect(stored().refresh_token).toBe('rt');
  });

  it('authFetch signs out on a rejected refresh', async () => {
    store({ expires_at: now() + 3600 });
    jwtExpiredThen(async () => res(400, { error: 'Invalid Refresh Token' }));
    const auth = await load();
    auth.restoreSession();
    await auth.authFetch('/x');
    expect(auth.getSession()).toBeNull();
  });

  it('authFetch keeps the session when the retried request fails on the network', async () => {
    store({ expires_at: now() + 3600 });
    jwtExpiredThen(
      async () => res(200, { access_token: 'new', refresh_token: 'rt2', expires_in: 3600 }),
      () => Promise.reject(new TypeError('Failed to fetch')),
    );
    const auth = await load();
    auth.restoreSession();
    await expect(auth.authFetch('/x')).rejects.toThrow(/fetch/);
    expect(stored().access_token).toBe('new');
  });
});

describe('password setup', () => {
  async function start(type = 'recovery') {
    vi.stubGlobal('fetch', vi.fn(async () => res(200, USER)));
    const auth = await load();
    await auth.setSessionFromTokens('tok', 'rt', { passwordSetup: type });
    return auth;
  }

  it.each(['recovery', 'invite'])('remembers %s across a reload and a refresh', async (type) => {
    await start(type);
    const auth = await load();
    await auth.restoreSessionAndRefresh();
    expect(auth.getSession().password_setup).toBe(type);
    vi.stubGlobal('fetch', vi.fn(async () => res(200, { access_token: 'n', refresh_token: 'r2', expires_in: 3600 })));
    await auth.refreshSession();
    expect(stored().password_setup).toBe(type);
  });

  it('PUTs the new password and clears the flag', async () => {
    const auth = await start();
    const fn = vi.fn(async () => res(200, USER));
    vi.stubGlobal('fetch', fn);
    await auth.updatePassword('newpass123');
    const [url, init] = fn.mock.calls[0];
    expect(url).toMatch(/\/auth\/v1\/user$/);
    expect(init.method).toBe('PUT');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ password: 'newpass123' });
    expect(auth.getSession().password_setup).toBeFalsy();
    expect(stored().password_setup).toBeFalsy();
  });

  it.each([
    [async () => res(422, { error_code: 'same_password', msg: 'x' }), /different/i],
    [async () => res(422, { error_code: 'weak_password', msg: 'Password is known to be weak' }), /known to be weak/],
    [async () => res(403, { error_code: 'session_not_found' }), /expired/i],
    [async () => res(429, {}), /too many/i],
    [async () => res(500, {}), /could not update/i],
    [() => Promise.reject(new TypeError('Failed to fetch')), /connection/i],
  ])('shows a clear error and keeps the flag (%#)', async (fail, message) => {
    const auth = await start();
    vi.stubGlobal('fetch', vi.fn(fail));
    await expect(auth.updatePassword('newpass123')).rejects.toThrow(message);
    expect(stored().password_setup).toBe('recovery');
  });

  it('signing out drops the flag', async () => {
    const auth = await start();
    await auth.signOut();
    expect(stored()).toBeNull();
  });
});
