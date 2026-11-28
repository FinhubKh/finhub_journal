/** URL prefix for the v2 (smoked glass) version of the app. */
export const V2_BASE = '/v2';

/** Where classic's "Try the new design" opens v2. */
export const V2_HOME = `${V2_BASE}/dashboard/overview`;

/** Prefix an app-internal path with a base ('' for classic, '/v2' for v2). */
export function joinBase(base, path) {
  if (!base) return path;
  if (!path || path === '/') return base;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Inverse of joinBase for a pathname. */
export function stripBase(base, pathname) {
  if (!base) return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}
