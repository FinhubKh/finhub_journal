/**
 * Host split: trader UI on journal.finhubkh.com, admin console on admin.finhubkh.com.
 * Same Vercel deploy; routing/guards branch on hostname.
 */

export const ADMIN_HOST = 'admin.finhubkh.com';
export const JOURNAL_HOST = 'journal.finhubkh.com';
export const ADMIN_ORIGIN = `https://${ADMIN_HOST}`;
export const JOURNAL_ORIGIN = `https://${JOURNAL_HOST}`;

const FORCE_ADMIN_KEY = 'finhub:admin-host';

function currentHostname() {
  if (typeof window === 'undefined') return '';
  return String(window.location.hostname || '').toLowerCase();
}

export function isLocalHost(hostname = currentHostname()) {
  const h = String(hostname || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

function readForceAdminHost() {
  if (typeof window === 'undefined') return false;
  try {
    const flag = new URLSearchParams(window.location.search).get('adminHost');
    if (flag === '1') {
      sessionStorage.setItem(FORCE_ADMIN_KEY, '1');
      return true;
    }
    if (flag === '0') {
      sessionStorage.removeItem(FORCE_ADMIN_KEY);
      return false;
    }
    return sessionStorage.getItem(FORCE_ADMIN_KEY) === '1';
  } catch {
    return false;
  }
}

/** True when this page should run the admin-only route surface. */
export function isAdminHost(hostname = currentHostname()) {
  const h = String(hostname || '').toLowerCase();
  if (h === ADMIN_HOST || h === 'admin.localhost') return true;
  if (isLocalHost(h) && readForceAdminHost()) return true;
  return false;
}

/**
 * Production journal host should bounce /v2/admin* to the admin subdomain.
 * Localhost keeps both surfaces so admin can be tested without DNS.
 */
export function shouldRedirectAdminOffJournal(hostname = currentHostname()) {
  return !isAdminHost(hostname) && !isLocalHost(hostname);
}

function withLeadingSlash(path) {
  if (!path) return '/';
  return path.startsWith('/') ? path : `/${path}`;
}

/** Absolute admin URL (same-origin path on localhost). */
export function adminAbsoluteUrl(path = '/v2/admin') {
  const p = withLeadingSlash(path);
  if (isLocalHost()) return p;
  return `${ADMIN_ORIGIN}${p}`;
}

/** Absolute journal URL (same-origin path on localhost). */
export function journalAbsoluteUrl(path = '/v2/dashboard') {
  const p = withLeadingSlash(path);
  if (isLocalHost()) return p;
  return `${JOURNAL_ORIGIN}${p}`;
}

/** Navigate to admin console; uses hard navigation when hosts differ. */
export function goAdminConsole(path = '/v2/admin') {
  const url = adminAbsoluteUrl(path);
  if (typeof window === 'undefined') return url;
  if (url.startsWith('http') && !url.startsWith(window.location.origin)) {
    window.location.assign(url);
    return url;
  }
  return url;
}

/** Navigate to trader dashboard; uses hard navigation when hosts differ. */
export function goJournalDashboard(path = '/v2/dashboard') {
  const url = journalAbsoluteUrl(path);
  if (typeof window === 'undefined') return url;
  if (url.startsWith('http') && !url.startsWith(window.location.origin)) {
    window.location.assign(url);
    return url;
  }
  return url;
}
