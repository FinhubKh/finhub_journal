import { describe, expect, it } from 'vitest';
import handler, { AUTH_ROUTES, resolveAuthRoute } from '../../../api/v1/auth.js';

function fakeRes() {
  const res = { statusCode: 0, body: undefined, headers: {} };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.end = () => res;
  return res;
}

describe('auth function router', () => {
  it('serves the four auth endpoints from one function', () => {
    expect(Object.keys(AUTH_ROUTES).sort()).toEqual(['refresh', 'reset', 'signin', 'signup']);
  });

  it('takes the route from the rewrite query, else from the public path', () => {
    expect(resolveAuthRoute({ query: { route: 'signin' }, url: '/api/v1/auth?route=signin' })).toBe('signin');
    expect(resolveAuthRoute({ query: {}, url: '/v1/auth/refresh' })).toBe('refresh');
    expect(resolveAuthRoute({ query: {}, url: '/v1/auth/signup?x=1' })).toBe('signup');
    expect(resolveAuthRoute({ query: { route: 'admin' }, url: '/api/v1/auth?route=admin' })).toBe('');
    expect(resolveAuthRoute({ url: '/api/v1/auth' })).toBe('');
  });

  it('rejects unknown routes and non-POST methods before any handler runs', async () => {
    const unknown = fakeRes();
    await handler({ method: 'POST', query: { route: 'nope' }, url: '/api/v1/auth?route=nope', headers: {} }, unknown);
    expect(unknown.statusCode).toBe(404);

    const get = fakeRes();
    await handler({ method: 'GET', query: { route: 'signin' }, url: '/api/v1/auth?route=signin', headers: {} }, get);
    expect(get.statusCode).toBe(405);
  });
});
