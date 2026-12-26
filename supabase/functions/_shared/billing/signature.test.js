import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TOLERANCE_SECONDS, hmacSha256Hex, parseSignatureHeader, timingSafeEqualText, verifySignature } from './signature.js';

const SECRET = 'whsec_test';
const BODY = '{"event":"payment.completed","data":{"id":"PU1"}}';
const NOW = 1_800_000_000;
const sign = (t, body = BODY, secret = SECRET) => createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
const header = (t, ...sigs) => [`t=${t}`, ...sigs.map((s) => `v1=${s}`)].join(',');

describe('parseSignatureHeader', () => {
  it('reads t and every v1', () => {
    const a = 'a'.repeat(64);
    const b = 'B'.repeat(64);
    expect(parseSignatureHeader(`t=123, v1=${a},v1=${b}`)).toEqual({ t: 123, v1: [a, 'b'.repeat(64)] });
  });
  it('ignores junk', () => {
    expect(parseSignatureHeader('t=abc,v1=xyz,foo')).toEqual({ t: null, v1: [] });
    expect(parseSignatureHeader(null)).toEqual({ t: null, v1: [] });
  });
});

describe('hmacSha256Hex', () => {
  it('matches node crypto', async () => {
    expect(await hmacSha256Hex(SECRET, `1.${BODY}`)).toBe(sign(1));
  });
});

describe('timingSafeEqualText', () => {
  it('compares', () => {
    expect(timingSafeEqualText('abc', 'abc')).toBe(true);
    expect(timingSafeEqualText('abc', 'abd')).toBe(false);
    expect(timingSafeEqualText('abc', 'abcd')).toBe(false);
  });
});

describe('verifySignature', () => {
  const verify = (h, body = BODY, opts = {}) => verifySignature({ header: h, rawBody: body, secret: SECRET, nowSeconds: NOW, ...opts });

  it('accepts a good signature', async () => {
    expect(await verify(header(NOW, sign(NOW)))).toEqual({ ok: true, t: NOW });
  });
  it('accepts when any v1 matches', async () => {
    expect((await verify(header(NOW, 'f'.repeat(64), sign(NOW)))).ok).toBe(true);
  });
  it('rejects a changed body', async () => {
    expect(await verify(header(NOW, sign(NOW)), BODY.replace('PU1', 'PU2'))).toEqual({ ok: false, reason: 'mismatch' });
  });
  it('rejects re-serialised JSON (bytes differ)', async () => {
    const reserialised = JSON.stringify(JSON.parse(BODY), null, 1);
    expect((await verify(header(NOW, sign(NOW)), reserialised)).ok).toBe(false);
  });
  it('rejects the wrong secret', async () => {
    expect(await verify(header(NOW, sign(NOW, BODY, 'other')))).toEqual({ ok: false, reason: 'mismatch' });
  });
  it('rejects old and future timestamps', async () => {
    const old = NOW - TOLERANCE_SECONDS - 1;
    const future = NOW + TOLERANCE_SECONDS + 1;
    expect(await verify(header(old, sign(old)))).toEqual({ ok: false, reason: 'stale' });
    expect(await verify(header(future, sign(future)))).toEqual({ ok: false, reason: 'stale' });
    const edge = NOW - TOLERANCE_SECONDS;
    expect((await verify(header(edge, sign(edge)))).ok).toBe(true);
  });
  it('rejects a missing or malformed header', async () => {
    expect(await verify(null)).toEqual({ ok: false, reason: 'malformed' });
    expect(await verify(`t=${NOW}`)).toEqual({ ok: false, reason: 'malformed' });
  });
  it('refuses everything without a secret', async () => {
    expect(await verify(header(NOW, sign(NOW)), BODY, { secret: '' })).toEqual({ ok: false, reason: 'no_secret' });
  });
});
