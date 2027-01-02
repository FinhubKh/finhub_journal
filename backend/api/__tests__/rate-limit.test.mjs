import { describe, it, expect, beforeEach } from 'vitest';
import { clientIp, consumeRateLimit, resetRateLimits } from '../rate-limit.mjs';

beforeEach(() => resetRateLimits());

describe('clientIp', () => {
  it('prefers cf-connecting-ip over x-forwarded-for', () => {
    expect(clientIp({
      headers: { 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': '172.71.0.9' },
    })).toBe('203.0.113.5');
    expect(clientIp({
      headers: { 'x-forwarded-for': '198.51.100.7, 172.71.0.9' },
    })).toBe('198.51.100.7');
  });

  const ip = (headers, extra = {}) => clientIp({ headers, ...extra });

  it.each(['173.245.48.1', '104.23.255.255', '131.0.75.1', '2606:4700::1', '2a06:98c7::1', '::ffff:172.71.0.9'])(
    'trusts cf-connecting-ip from Cloudflare edge %s', (edge) => {
      expect(ip({ 'cf-connecting-ip': '203.0.113.5', 'x-real-ip': edge })).toBe('203.0.113.5');
      expect(ip({ 'cf-connecting-ip': '2001:db8::5', 'x-vercel-forwarded-for': edge })).toBe('2001:db8::5');
    });

  it.each(['198.51.100.7', '104.32.0.1', '131.0.76.1', '2a06:98c8::1', '2001:db8::1'])(
    'ignores a spoofed cf-connecting-ip from %s', (peer) => {
      expect(ip({ 'cf-connecting-ip': '203.0.113.5', 'x-real-ip': peer, 'x-forwarded-for': '172.71.0.9' })).toBe(peer);
      expect(ip({ 'cf-connecting-ip': '203.0.113.5', 'x-vercel-forwarded-for': peer })).toBe(peer);
    });

  it('ignores a malformed cf-connecting-ip', () => {
    expect(ip({ 'cf-connecting-ip': 'junk', 'x-real-ip': '172.71.0.9' })).toBe('172.71.0.9');
  });

  it('falls back to the socket in local dev', () => {
    expect(ip({}, { socket: { remoteAddress: '127.0.0.1' } })).toBe('127.0.0.1');
    expect(ip({ 'cf-connecting-ip': '203.0.113.5' }, { socket: { remoteAddress: '127.0.0.1' } })).toBe('127.0.0.1');
    expect(ip({})).toBe('unknown');
  });
});

describe('consumeRateLimit', () => {
  it('allows up to the limit then rejects', () => {
    expect(consumeRateLimit('t', { limit: 2, windowMs: 60_000 }).ok).toBe(true);
    expect(consumeRateLimit('t', { limit: 2, windowMs: 60_000 }).ok).toBe(true);
    const blocked = consumeRateLimit('t', { limit: 2, windowMs: 60_000 });
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(429);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it('isolates keys', () => {
    expect(consumeRateLimit('a', { limit: 1, windowMs: 60_000 }).ok).toBe(true);
    expect(consumeRateLimit('b', { limit: 1, windowMs: 60_000 }).ok).toBe(true);
  });
});
