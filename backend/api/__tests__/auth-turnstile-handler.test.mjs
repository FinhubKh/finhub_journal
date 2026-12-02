import { describe, it, expect, vi } from 'vitest';
import { handleAuthReset, handleAuthSignup } from '../auth-turnstile-handler.mjs';

const ENV = {
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
  TURNSTILE_SECRET: 'test-secret',
  TURNSTILE_HOSTNAMES: 'localhost,journal.finhubkh.com',
};

function makeReq(body, headers = {}) {
  return { body, headers };
}

function turnstileOk(action = 'signup', hostname = 'localhost') {
  return {
    ok: true,
    json: async () => ({ success: true, action, hostname }),
  };
}

describe('handleAuthSignup', () => {
  it('rejects missing turnstile token', async () => {
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'secret123' }),
      { env: ENV, fetch: vi.fn() },
    );
    expect(result.status).toBe(403);
    expect(result.body.error).toMatch(/verification/i);
  });

  it('rejects failed turnstile verification', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: false }),
    });
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'secret123', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl },
    );
    expect(result.status).toBe(403);
  });

  it('proxies signup to Supabase after turnstile passes', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signup'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'at', user: { id: 'u1' } }),
      });

    const result = await handleAuthSignup(
      makeReq({
        email: 'a@b.com',
        password: 'secret123',
        display_name: 'Ada',
        turnstile_token: 'tok',
      }),
      { env: ENV, fetch: fetchImpl },
    );

    expect(result.status).toBe(200);
    expect(result.body.access_token).toBe('at');
    expect(fetchImpl.mock.calls[0][0]).toContain('challenges.cloudflare.com/turnstile');
    expect(fetchImpl.mock.calls[1][0]).toBe('https://example.supabase.co/auth/v1/signup');
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({
      email: 'a@b.com',
      password: 'secret123',
      data: { display_name: 'Ada' },
    });
  });
});

describe('handleAuthReset', () => {
  it('proxies recover after turnstile passes', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('password_reset'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const result = await handleAuthReset(
      makeReq({ email: 'a@b.com', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl },
    );

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ok: true });
    expect(fetchImpl.mock.calls[1][0]).toBe('https://example.supabase.co/auth/v1/recover');
  });

  it('rejects wrong turnstile action', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(turnstileOk('signup'));
    const result = await handleAuthReset(
      makeReq({ email: 'a@b.com', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl },
    );
    expect(result.status).toBe(403);
  });
});
