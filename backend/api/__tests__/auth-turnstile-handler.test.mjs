import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleAuthRefresh,
  handleAuthReset,
  handleAuthSignIn,
  handleAuthSignup,
} from '../auth-turnstile-handler.mjs';
import { resetRateLimits } from '../rate-limit.mjs';

const ENV = {
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
  TURNSTILE_SECRET: 'test-secret',
  TURNSTILE_HOSTNAMES: 'localhost,desk.finhubkh.com',
};

const allowRate = () => ({ ok: true });

function makeReq(body, headers = {}) {
  return { body, headers };
}

function turnstileOk(action = 'signup', hostname = 'localhost') {
  return {
    ok: true,
    json: async () => ({ success: true, action, hostname }),
  };
}

beforeEach(() => resetRateLimits());

describe('handleAuthSignup', () => {
  it('rejects missing turnstile token', async () => {
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'secret123' }),
      { env: ENV, fetch: vi.fn(), rateLimit: allowRate },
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
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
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
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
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

  it('prefers cf-connecting-ip over x-forwarded-for for Turnstile remoteip', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signup', 'desk.finhubkh.com'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'at', user: { id: 'u1' } }),
      });

    const result = await handleAuthSignup(
      makeReq(
        { email: 'a@b.com', password: 'secret123', turnstile_token: 'tok' },
        { 'cf-connecting-ip': '203.0.113.42', 'x-forwarded-for': '172.71.10.1' },
      ),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );

    expect(result.status).toBe(200);
    const body = fetchImpl.mock.calls[0][1].body;
    expect(body.get('remoteip')).toBe('203.0.113.42');
  });

  it('rate-limits signup attempts', async () => {
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'x', turnstile_token: 'tok' }),
      {
        env: ENV,
        fetch: vi.fn(),
        rateLimit: () => ({ ok: false, status: 429, error: 'Too many requests. Please try again shortly.', retryAfterSec: 60 }),
      },
    );
    expect(result.status).toBe(429);
  });
});

describe('handleAuthReset', () => {
  it('proxies recover after turnstile passes', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('password_reset'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const result = await handleAuthReset(
      makeReq({ email: 'a@b.com', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ok: true });
    expect(fetchImpl.mock.calls[1][0]).toBe('https://example.supabase.co/auth/v1/recover');
  });

  it('rejects wrong turnstile action', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(turnstileOk('signup'));
    const result = await handleAuthReset(
      makeReq({ email: 'a@b.com', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(403);
  });
});

describe('handleAuthSignIn', () => {
  it('rejects missing turnstile token', async () => {
    const result = await handleAuthSignIn(
      makeReq({ email: 'a@b.com', password: 'secret123' }),
      { env: ENV, fetch: vi.fn(), rateLimit: allowRate },
    );
    expect(result.status).toBe(403);
    expect(result.body.error).toMatch(/verification/i);
  });

  it('proxies password grant after turnstile passes', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signin'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'at', refresh_token: 'rt' }),
      });
    const result = await handleAuthSignIn(
      makeReq({ email: 'a@b.com', password: 'secret123', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[1][0]).toContain('grant_type=password');
  });

  it('maps bad credentials to a generic 401', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signin'))
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error_description: 'Invalid login credentials' }),
      });
    const result = await handleAuthSignIn(
      makeReq({ email: 'a@b.com', password: 'nope', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(401);
    expect(result.body.error).toBe('Invalid email or password.');
  });
});

describe('handleAuthRefresh', () => {
  it('proxies refresh_token grant', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'at2', refresh_token: 'rt2' }),
    });
    const result = await handleAuthRefresh(
      makeReq({ refresh_token: 'rt' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[0][0]).toContain('grant_type=refresh_token');
  });

  const refresh = (fetchImpl) => handleAuthRefresh(makeReq({ refresh_token: 'rt' }), { env: ENV, fetch: fetchImpl, rateLimit: allowRate });

  it.each([400, 403, 429, 500, 503])('passes upstream %i through', async (status) => {
    const result = await refresh(vi.fn().mockResolvedValue({ ok: false, status, json: async () => ({ msg: 'nope' }) }));
    expect(result.status).toBe(status);
  });

  it('reports an unreachable upstream as 502', async () => {
    expect((await refresh(vi.fn().mockRejectedValue(new TypeError('fetch failed')))).status).toBe(502);
  });

  it('reports a 2xx without a token as 502', async () => {
    expect((await refresh(vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }))).status).toBe(502);
  });
});

describe('auth error messages', () => {
  it('hides whether an email is already registered', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signup'))
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ msg: 'User already registered' }),
      });
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'secret123', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Could not create the account.');
  });
});

describe('handleAuthSignup password policy', () => {
  it('rejects passwords shorter than 8 characters', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(turnstileOk('signup'));
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'short', turnstile_token: 'tok' }),
      { env: ENV, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/8 characters/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('auth proxy uses the service role after Turnstile', () => {
  const ENV_WITH_SERVICE = { ...ENV, SUPABASE_SERVICE_ROLE_KEY: 'service-role-key' };

  it('signs up with the service role so Supabase CAPTCHA can stay on', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signup'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'at', user: { id: 'u1' } }),
      });
    const result = await handleAuthSignup(
      makeReq({ email: 'a@b.com', password: 'secret123', turnstile_token: 'tok' }),
      { env: ENV_WITH_SERVICE, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[1][1].headers.apikey).toBe('service-role-key');
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBe('Bearer service-role-key');
  });

  it('signs in with the service role after Turnstile', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('signin'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'at', refresh_token: 'rt' }),
      });
    const result = await handleAuthSignIn(
      makeReq({ email: 'a@b.com', password: 'secret123', turnstile_token: 'tok' }),
      { env: ENV_WITH_SERVICE, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[1][1].headers.apikey).toBe('service-role-key');
  });

  it('sends password reset with the service role after Turnstile', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(turnstileOk('password_reset'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    const result = await handleAuthReset(
      makeReq({ email: 'a@b.com', turnstile_token: 'tok' }),
      { env: ENV_WITH_SERVICE, fetch: fetchImpl, rateLimit: allowRate },
    );
    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[1][1].headers.apikey).toBe('service-role-key');
  });
});
