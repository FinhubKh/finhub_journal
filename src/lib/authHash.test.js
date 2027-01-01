import { describe, expect, it } from 'vitest';
import { sessionTokensFromHash } from './authHash.js';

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
