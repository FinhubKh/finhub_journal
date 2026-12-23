/**
 * In-process sliding-window rate limiter (per serverless isolate).
 * Pair with Cloudflare rate limits for edge enforcement.
 */

const buckets = new Map();
const MAX_BUCKETS = 4096;
let lastPrune = Date.now();

/** Remove stale buckets every 60 s to prevent memory growth in long-lived isolates. */
function pruneIfNeeded(windowMs) {
  const now = Date.now();
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  const maxAge = Math.max(windowMs || 3_600_000, 3_600_000);
  for (const [key, arr] of buckets) {
    const live = arr.filter((t) => now - t < maxAge);
    if (live.length === 0) buckets.delete(key);
    else buckets.set(key, live);
  }
  // Hard cap: if still too many keys, drop the oldest half
  if (buckets.size > MAX_BUCKETS) {
    const keys = [...buckets.keys()];
    for (let i = 0; i < keys.length - MAX_BUCKETS / 2; i++) buckets.delete(keys[i]);
  }
}

export function clientIp(req) {
  const cf = req.headers?.['cf-connecting-ip'] || req.headers?.['CF-Connecting-IP'] || '';
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xf = req.headers?.['x-forwarded-for'] || req.headers?.['X-Forwarded-For'] || '';
  if (typeof xf === 'string' && xf.trim()) return xf.split(',')[0].trim();
  return String(req.headers?.['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}

/**
 * @returns {{ ok: true } | { ok: false, status: 429, error: string, retryAfterSec: number }}
 */
export function consumeRateLimit(key, { limit, windowMs } = {}) {
  if (!key || !Number.isFinite(limit) || limit <= 0 || !Number.isFinite(windowMs) || windowMs <= 0) {
    return { ok: true };
  }
  pruneIfNeeded(windowMs);
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    const oldest = arr[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return {
      ok: false,
      status: 429,
      error: 'Too many requests. Please try again shortly.',
      retryAfterSec,
    };
  }
  arr.push(now);
  buckets.set(key, arr);
  return { ok: true };
}

/** Test helper */
export function resetRateLimits() {
  buckets.clear();
}
