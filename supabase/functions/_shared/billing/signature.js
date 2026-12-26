/**
 * CutLuy webhook signatures. Every delivery carries `X-CutLuy-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>`,
 * the HMAC of `${t}.${rawBody}` with the endpoint secret. Verify the raw body before parsing it: parsed and
 * re-serialised JSON has different bytes and never matches.
 */
export const TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

export function parseSignatureHeader(header) {
  const out = { t: null, v1: [] };
  for (const part of String(header ?? '').split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === 't' && /^\d{1,12}$/.test(value)) out.t = Number(value);
    else if (key === 'v1' && /^[0-9a-f]{64}$/i.test(value)) out.v1.push(value.toLowerCase());
  }
  return out;
}

export async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant time for equal lengths (64 hex characters here); different lengths are simply unequal. */
export function timingSafeEqualText(a, b) {
  const x = String(a);
  const y = String(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** `{ ok: true, t }` or `{ ok: false, reason }` with reason no_secret | malformed | stale | mismatch. */
export async function verifySignature({ header, rawBody, secret, nowSeconds }) {
  if (!secret) return { ok: false, reason: 'no_secret' };
  const { t, v1 } = parseSignatureHeader(header);
  if (t === null || v1.length === 0) return { ok: false, reason: 'malformed' };
  if (Math.abs(nowSeconds - t) > TOLERANCE_SECONDS) return { ok: false, reason: 'stale' };
  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`);
  // Compare every candidate, so the time taken does not depend on which one matched.
  let match = false;
  for (const candidate of v1) match = timingSafeEqualText(candidate, expected) || match;
  return match ? { ok: true, t } : { ok: false, reason: 'mismatch' };
}
