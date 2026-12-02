import { describe, it, expect, beforeEach } from 'vitest';
import { consumeRateLimit, resetRateLimits } from '../rate-limit.mjs';

beforeEach(() => resetRateLimits());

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
