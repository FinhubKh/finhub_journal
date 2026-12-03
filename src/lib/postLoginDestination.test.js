import { describe, expect, it } from 'vitest';
import { ADMIN_ORIGIN, JOURNAL_ORIGIN } from './adminHost';
import { postLoginDestination } from './postLoginDestination';

const appPath = (p) => `/v2${p.startsWith('/') ? p : `/${p}`}`;

describe('postLoginDestination', () => {
  it('sends admins on the admin host to the admin console', () => {
    expect(postLoginDestination({ isAdmin: true, appPath, adminHost: true })).toEqual({
      type: 'in',
      to: '/v2/admin',
    });
  });

  it('sends admins off the admin host toward the admin console', () => {
    const dest = postLoginDestination({ isAdmin: true, appPath, adminHost: false });
    if (dest.type === 'out') {
      expect(dest.href).toBe(`${ADMIN_ORIGIN}/v2/admin`);
    } else {
      expect(dest).toEqual({ type: 'in', to: '/v2/admin' });
    }
  });

  it('sends traders on the admin host to the journal dashboard', () => {
    const dest = postLoginDestination({ isAdmin: false, appPath, adminHost: true });
    if (dest.type === 'out') {
      expect(dest.href).toBe(`${JOURNAL_ORIGIN}/v2/dashboard`);
    } else {
      expect(dest).toEqual({ type: 'in', to: '/v2/dashboard' });
    }
  });

  it('sends traders on the journal host to the trader dashboard', () => {
    expect(postLoginDestination({ isAdmin: false, appPath, adminHost: false })).toEqual({
      type: 'in',
      to: '/v2/dashboard',
    });
  });
});
