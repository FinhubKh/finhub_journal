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

function clientIp(req) {
  const xf = req.headers?.['x-forwarded-for'] || req.headers?.['X-Forwarded-For'] || '';
  if (typeof xf === 'string' && xf.trim()) return xf.split(',')[0].trim();
  return req.headers?.['x-real-ip'] || req.socket?.remoteAddress || undefined;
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
  fetchImpl = fetch,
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
      return { ok: false, status: 403, error: 'Verification failed' };
    }
    result = await res.json();
  } catch {
    return { ok: false, status: 403, error: 'Verification failed' };
  }

  const hostname = String(result?.hostname || '').toLowerCase();
  if (
    !result?.success
    || result.action !== expectedAction
    || !hostnames.has(hostname)
  ) {
    return { ok: false, status: 403, error: 'Verification failed' };
  }

  return { ok: true };
}

export async function requireTurnstile(req, { expectedAction, deps, fetchImpl = fetch }) {
  const token = String(req.body?.turnstile_token || req.body?.['cf-turnstile-response'] || '').trim();
  const cfg = deps || getTurnstileDepsFromEnv();
  return verifyTurnstileToken({
    token,
    expectedAction,
    secret: cfg.secret,
    hostnames: cfg.hostnames,
    remoteip: clientIp(req),
    fetchImpl,
  });
}
