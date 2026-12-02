/**
 * Auth endpoints gated by Turnstile:
 *   POST /v1/auth/signup  — { email, password, display_name?, turnstile_token }
 *   POST /v1/auth/reset   — { email, turnstile_token }
 */

import { readJsonBody } from './api-shared.mjs';
import { getTurnstileDepsFromEnv, requireTurnstile } from './turnstile.mjs';

function supabaseAuthConfig(env = process.env) {
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '',
  };
}

async function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  return readJsonBody(req);
}

export async function handleAuthSignup(req, deps = {}) {
  const env = deps.env || process.env;
  const { supabaseUrl, anonKey } = supabaseAuthConfig(env);
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Auth service is not configured' } };
  }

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

  const payload = displayName
    ? { email, password, data: { display_name: displayName } }
    : { email, password };

  const res = await (deps.fetch || fetch)(`${supabaseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.error_code || data.msg) {
    return {
      status: res.status >= 400 ? res.status : 400,
      body: {
        error: data.error_description || data.msg || data.error?.message || data.error || 'Sign up failed',
      },
    };
  }
  return { status: 200, body: data };
}

export async function handleAuthReset(req, deps = {}) {
  const env = deps.env || process.env;
  const { supabaseUrl, anonKey } = supabaseAuthConfig(env);
  if (!supabaseUrl || !anonKey) {
    return { status: 500, body: { error: 'Auth service is not configured' } };
  }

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
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
    },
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
