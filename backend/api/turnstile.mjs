/**
 * Cloudflare Turnstile siteverify helper (server-only).
 */

export function getTurnstileDepsFromEnv(env = process.env) {
  return {
    secret: env.TURNSTILE_SECRET || '',
    hostnames: new Set(
      String(env.TURNSTILE_HOSTNAMES || '')
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    ),
  };
}

function headerValue(headers, name) {
  if (!headers) return '';
  const direct = headers[name];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  return '';
}

/**
 * Prefer CF-Connecting-IP when proxied through Cloudflare in front of Vercel:
 * Vercel's x-forwarded-for otherwise holds Cloudflare's edge proxy IP rather than the visitor's.
 */
export function resolveClientIp(req) {
  const cf = headerValue(req?.headers, 'cf-connecting-ip');
  if (cf) return { ip: cf, source: 'cf-connecting-ip' };
  const xf = headerValue(req?.headers, 'x-forwarded-for');
  if (xf) return { ip: xf.split(',')[0].trim(), source: 'x-forwarded-for' };
  const real = headerValue(req?.headers, 'x-real-ip');
  if (real) return { ip: real, source: 'x-real-ip' };
  const sock = req?.socket?.remoteAddress;
  if (typeof sock === 'string' && sock.trim()) return { ip: sock.trim(), source: 'socket' };
  return { ip: undefined, source: 'none' };
}

/**
 * Verify a Turnstile token for a specific action.
 * @returns {{ ok: true } | { ok: false, status: number, error: string }}
 */
export async function verifyTurnstileToken({
  token,
  expectedAction,
  secret,
  hostnames,
  remoteip,
  ipSource = 'none',
  fetchImpl = fetch,
  log = console.warn,
}) {
  if (!secret || !(hostnames instanceof Set) || hostnames.size === 0) {
    return { ok: false, status: 500, error: 'Turnstile is not configured' };
  }
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) {
    return { ok: false, status: 403, error: 'Verification required' };
  }

  let result;
  try {
    const body = new URLSearchParams({
      secret,
      response: token,
    });
    if (remoteip) body.set('remoteip', String(remoteip));

    const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      log?.('[turnstile] siteverify http error', { status: res.status, expectedAction, ipSource });
      return { ok: false, status: 403, error: 'Verification failed' };
    }
    result = await res.json();
  } catch (err) {
    log?.('[turnstile] siteverify request error', { message: err?.message || 'unknown', expectedAction, ipSource });
    return { ok: false, status: 403, error: 'Verification failed' };
  }

  const hostname = String(result?.hostname || '').toLowerCase();
  if (
    !result?.success
    || result.action !== expectedAction
    || !hostnames.has(hostname)
  ) {
    log?.('[turnstile] verify rejected', {
      success: Boolean(result?.success),
      errorCodes: Array.isArray(result?.['error-codes']) ? result['error-codes'] : [],
      action: result?.action || '',
      expectedAction,
      hostname,
      hostnameAllowed: hostnames.has(hostname),
      ipSource,
    });
    return { ok: false, status: 403, error: 'Verification failed' };
  }

  return { ok: true };
}

export async function requireTurnstile(req, { expectedAction, deps, fetchImpl = fetch, log = console.warn }) {
  const token = String(req.body?.turnstile_token || req.body?.['cf-turnstile-response'] || '').trim();
  const cfg = deps || getTurnstileDepsFromEnv();
  const { ip, source } = resolveClientIp(req);
  return verifyTurnstileToken({
    token,
    expectedAction,
    secret: cfg.secret,
    hostnames: cfg.hostnames,
    remoteip: ip,
    ipSource: source,
    fetchImpl,
    log,
  });
}
