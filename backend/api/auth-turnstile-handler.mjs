/**
 * Auth endpoints (proxied so the browser does not hit Supabase Auth directly):
 *   POST /v1/auth/signup   — Turnstile + rate limit
 *   POST /v1/auth/reset    — Turnstile + rate limit
 *   POST /v1/auth/signin   — Turnstile + rate limit (credential stuffing)
 *   POST /v1/auth/refresh  — rate limit
 */

import { readJsonBody } from './api-shared.mjs';
import { clientIp, consumeRateLimit } from './rate-limit.mjs';
import { getTurnstileDepsFromEnv, requireTurnstile } from './turnstile.mjs';

function supabaseAuthConfig(env = process.env) {
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '',
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
  };
}

function supabaseAuthHeaders(cfg, extra = {}) {
  // Service role skips GoTrue CAPTCHA. Direct anon-key callers cannot.
  const key = cfg.serviceKey || cfg.anonKey;
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra,
  };
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  return readJsonBody(req);
}

function rateLimitOrReject(req, bucket, { limit, windowMs }) {
  const ip = clientIp(req);
  return consumeRateLimit(`${bucket}:${ip}`, { limit, windowMs });
}

export async function handleAuthSignup(req, deps = {}) {
  const env = deps.env || process.env;
  const cfg = supabaseAuthConfig(env);
  const { supabaseUrl, anonKey } = cfg;
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Auth service is not configured' } };
  }

  const rl = (deps.rateLimit || rateLimitOrReject)(req, 'auth-signup', { limit: 10, windowMs: 60 * 60 * 1000 });
  if (!rl.ok) return { status: rl.status, body: { error: rl.error }, headers: { 'Retry-After': String(rl.retryAfterSec) } };

  let body;
  try {
    body = await parseBody(req);
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }
  req.body = body;

  const gate = await requireTurnstile(req, {
    expectedAction: 'signup',
    deps: deps.turnstile || getTurnstileDepsFromEnv(env),
    fetchImpl: deps.fetch || fetch,
  });
  if (!gate.ok) return { status: gate.status, body: { error: gate.error } };

  const email = String(body.email || '').trim();
  const password = String(body.password || '');
  const displayName = String(body.display_name || body.displayName || '').trim();
  if (!email || !password) {
    return { status: 400, body: { error: 'email and password are required' } };
  }
  if (password.length < 8) {
    return { status: 400, body: { error: 'Password must be at least 8 characters.' } };
  }

  const payload = displayName
    ? { email, password, data: { display_name: displayName } }
    : { email, password };

  const res = await (deps.fetch || fetch)(`${supabaseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: supabaseAuthHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.error_code || data.msg) {
    return {
      status: res.status >= 400 ? res.status : 400,
      body: {
        error: 'Could not create the account.',
      },
    };
  }
  return { status: 200, body: data };
}

export async function handleAuthReset(req, deps = {}) {
  const env = deps.env || process.env;
  const cfg = supabaseAuthConfig(env);
  const { supabaseUrl, anonKey } = cfg;
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Auth service is not configured' } };
  }

  const rl = (deps.rateLimit || rateLimitOrReject)(req, 'auth-reset', { limit: 8, windowMs: 60 * 60 * 1000 });
  if (!rl.ok) return { status: rl.status, body: { error: rl.error }, headers: { 'Retry-After': String(rl.retryAfterSec) } };

  let body;
  try {
    body = await parseBody(req);
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }
  req.body = body;

  const gate = await requireTurnstile(req, {
    expectedAction: 'password_reset',
    deps: deps.turnstile || getTurnstileDepsFromEnv(env),
    fetchImpl: deps.fetch || fetch,
  });
  if (!gate.ok) return { status: gate.status, body: { error: gate.error } };

  const email = String(body.email || '').trim();
  if (!email) return { status: 400, body: { error: 'email is required' } };

  const res = await (deps.fetch || fetch)(`${supabaseUrl}/auth/v1/recover`, {
    method: 'POST',
    headers: supabaseAuthHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    return {
      status: res.status >= 400 ? res.status : 400,
      body: { error: data.msg || data.error_description || 'Could not send reset email.' },
    };
  }
  return { status: 200, body: { ok: true } };
}

export async function handleAuthSignIn(req, deps = {}) {
  const env = deps.env || process.env;
  const cfg = supabaseAuthConfig(env);
  const { supabaseUrl, anonKey } = cfg;
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Auth service is not configured' } };
  }

  const rl = (deps.rateLimit || rateLimitOrReject)(req, 'auth-signin', { limit: 30, windowMs: 15 * 60 * 1000 });
  if (!rl.ok) return { status: rl.status, body: { error: rl.error }, headers: { 'Retry-After': String(rl.retryAfterSec) } };

  let body;
  try {
    body = await parseBody(req);
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  req.body = body;

  const gate = await requireTurnstile(req, {
    expectedAction: 'signin',
    deps: deps.turnstile || getTurnstileDepsFromEnv(env),
    fetchImpl: deps.fetch || fetch,
  });
  if (!gate.ok) return { status: gate.status, body: { error: gate.error } };

  const email = String(body.email || '').trim();
  const password = String(body.password || '');
  if (!email || !password) {
    return { status: 400, body: { error: 'email and password are required' } };
  }

  const res = await (deps.fetch || fetch)(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: supabaseAuthHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.error_code || data.msg || !data.access_token) {
    return {
      status: 401,
      body: { error: 'Invalid email or password.' },
    };
  }
  return { status: 200, body: data };
}

export async function handleAuthRefresh(req, deps = {}) {
  const env = deps.env || process.env;
  const cfg = supabaseAuthConfig(env);
  const { supabaseUrl, anonKey } = cfg;
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Auth service is not configured' } };
  }

  const rl = (deps.rateLimit || rateLimitOrReject)(req, 'auth-refresh', { limit: 120, windowMs: 15 * 60 * 1000 });
  if (!rl.ok) return { status: rl.status, body: { error: rl.error }, headers: { 'Retry-After': String(rl.retryAfterSec) } };

  let body;
  try {
    body = await parseBody(req);
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  const refreshToken = String(body.refresh_token || body.refreshToken || '').trim();
  if (!refreshToken) {
    return { status: 400, body: { error: 'refresh_token is required' } };
  }

  // The client signs out only on a definite rejection (400/401/403), so upstream statuses pass
  // through unchanged and anything inconclusive is a 502.
  let res;
  try {
    res = await (deps.fetch || fetch)(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    return { status: 502, body: { error: 'Auth service is unreachable' } };
  }
  const data = (await res.json().catch(() => ({}))) || {};
  if (!res.ok || !data.access_token) {
    return {
      status: res.status >= 400 ? res.status : 502,
      body: { error: data.msg || data.error_description || 'Refresh failed' },
    };
  }
  return { status: 200, body: data };
}
