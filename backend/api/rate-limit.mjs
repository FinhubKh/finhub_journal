/**
 * In-process sliding-window rate limiter (per serverless isolate).
 * Pair with Cloudflare rate limits for edge enforcement.
 */

import { BlockList, isIP } from 'node:net';

// https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6
const CLOUDFLARE_RANGES = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

const family = (ip) => (isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [net, bits] = range.split('/');
  cloudflare.addSubnet(net, Number(bits), family(net));
}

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

function header(req, name) {
  const headers = req?.headers || {};
  let value = headers[name];
  if (value == null) {
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
    value = key ? headers[key] : '';
  }
  if (Array.isArray(value)) value = value[0];
  return typeof value === 'string' ? value.split(',')[0].trim() : '';
}

function isCloudflareIp(ip) {
  return isIP(ip) !== 0 && cloudflare.check(ip, family(ip));
}

/**
 * Vercel sets x-real-ip / x-vercel-forwarded-for / x-forwarded-for to the peer it saw. Behind
 * Cloudflare that peer is a Cloudflare edge and the visitor is in cf-connecting-ip. Anyone can
 * send that header directly, so it counts only when the peer is inside Cloudflare's ranges.
 * Local dev has no proxy headers and falls back to the socket address.
 */
export function clientIp(req) {
  const peer = header(req, 'x-vercel-forwarded-for')
    || header(req, 'x-real-ip')
    || header(req, 'x-forwarded-for')
    || String(req?.socket?.remoteAddress || '');
  if (isCloudflareIp(peer)) {
    const cf = header(req, 'cf-connecting-ip');
    if (isIP(cf)) return cf;
  }
  return peer || 'unknown';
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
