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
