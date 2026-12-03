import { handleCorsPreflight, applyCors } from '../_cors.js';
import {
  handleAuthRefresh,
  handleAuthReset,
  handleAuthSignIn,
  handleAuthSignup,
} from '../../backend/api/auth-turnstile-handler.mjs';

/**
 * All auth proxy endpoints in one serverless function: the Hobby plan allows at most 12 functions
 * per deployment. vercel.json rewrites /v1/auth/<route> to /api/v1/auth?route=<route>, the same
 * pattern as mt5-bridge.js. Each route keeps its own rate-limit bucket inside its handler.
 */
export const config = { maxDuration: 15 };

export const AUTH_ROUTES = {
  signup: { handle: handleAuthSignup, failure: 'Sign up failed' },
  reset: { handle: handleAuthReset, failure: 'Reset failed' },
  signin: { handle: handleAuthSignIn, failure: 'Sign in failed' },
  refresh: { handle: handleAuthRefresh, failure: 'Refresh failed' },
};

const known = (name) => (Object.hasOwn(AUTH_ROUTES, name) ? name : '');

/** Route from the rewrite's ?route=, else from a direct /v1/auth/<route> path; '' if unknown. */
export function resolveAuthRoute(req) {
  const fromQuery = String(req.query?.route || '').trim();
  if (fromQuery) return known(fromQuery);
  const path = String(req.url || '').split('?')[0];
  const m = path.match(/\/auth\/([a-z]+)\/?$/);
  return m ? known(m[1]) : '';
}

export default async function handler(req, res) {
  if (handleCorsPreflight(req, res)) return;
  applyCors(req, res);

  const route = AUTH_ROUTES[resolveAuthRoute(req)];
  if (!route) {
    res.status(404).json({ error: 'Unknown auth route' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const result = await route.handle(req);
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    }
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err.message || route.failure });
  }
}
