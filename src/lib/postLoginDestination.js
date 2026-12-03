import { adminAbsoluteUrl, isAdminHost, journalAbsoluteUrl } from './adminHost';

/**
 * Where GuestRoute should send an authenticated user after login / session restore.
 * Returns either an in-app path (`type: 'in'`) or a cross-host href (`type: 'out'`).
 */
export function postLoginDestination({ isAdmin, appPath, adminHost = isAdminHost() }) {
  if (isAdmin) {
    if (adminHost) return { type: 'in', to: appPath('/admin') };
    const href = adminAbsoluteUrl('/v2/admin');
    if (href.startsWith('http')) return { type: 'out', href };
    return { type: 'in', to: href };
  }
  if (adminHost) {
    const href = journalAbsoluteUrl('/v2/dashboard');
    if (href.startsWith('http')) return { type: 'out', href };
    return { type: 'in', to: href };
  }
  return { type: 'in', to: appPath('/dashboard') };
}
