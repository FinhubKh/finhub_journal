import { describe, expect, it } from 'vitest';
import { authCallbackFromUrl, sessionTokensFromHash } from './authHash.js';

describe('sessionTokensFromHash', () => {
  it('accepts recovery tokens from the URL hash', () => {
    expect(sessionTokensFromHash('#access_token=aaa&refresh_token=bbb&type=recovery')).toEqual({
      accessToken: 'aaa',
      refreshToken: 'bbb',
      type: 'recovery',
    });
  });

  it('rejects hash tokens that are not a recovery or invite callback', () => {
    expect(sessionTokensFromHash('#access_token=aaa&refresh_token=bbb')).toBeNull();
    expect(sessionTokensFromHash('#access_token=aaa&refresh_token=bbb&type=signup')).toBeNull();
  });
});

describe('authCallbackFromUrl', () => {
  it('turns a signup confirmation into a notice without accepting its tokens', () => {
    const cb = authCallbackFromUrl({ pathname: '/', search: '', hash: '#access_token=aaa&refresh_token=bbb&type=signup' });
    expect(cb).toEqual({ notice: { kind: 'success', message: 'Email confirmed, please sign in.' }, url: '/login' });
  });

  it('strips other hash tokens silently', () => {
    expect(authCallbackFromUrl({ pathname: '/v2/pricing', search: '?a=1', hash: '#access_token=aaa&type=magiclink' }))
      .toEqual({ notice: null, url: '/v2/pricing?a=1' });
  });

  it('explains an expired or used link', () => {
    const cb = authCallbackFromUrl({ pathname: '/', search: '', hash: '#error=access_denied&error_code=otp_expired&error_description=x' });
    expect(cb.notice.kind).toBe('error');
    expect(cb.notice.message).toMatch(/expired/i);
    expect(cb.url).toBe('/login');
  });

  it('leaves recovery callbacks and ordinary hashes alone', () => {
    expect(authCallbackFromUrl({ pathname: '/', search: '', hash: '#access_token=aaa&type=recovery' })).toBeNull();
    expect(authCallbackFromUrl({ pathname: '/', search: '', hash: '#pricing' })).toBeNull();
    expect(authCallbackFromUrl({ pathname: '/', search: '', hash: '' })).toBeNull();
  });
});
