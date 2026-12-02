import { loadEnv } from './backend/api/load-env.mjs';
import {
  handleAuthRefresh,
  handleAuthReset,
  handleAuthSignIn,
  handleAuthSignup,
} from './backend/api/auth-turnstile-handler.mjs';

function sendJson(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

/** Dev middleware: POST /v1/auth/{signup,reset,signin,refresh}. */
export function authDevApiPlugin() {
  return {
    name: 'finhub-auth-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const handlers = {
          '/v1/auth/signup': handleAuthSignup,
          '/v1/auth/reset': handleAuthReset,
          '/v1/auth/signin': handleAuthSignIn,
          '/v1/auth/refresh': handleAuthRefresh,
        };
        const handle = handlers[pathname];
        if (!handle) return next();

        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }

        try {
          const env = { ...process.env, ...loadEnv() };
          const result = await handle(req, { env });
          sendJson(res, result.status, result.body, result.headers || {});
        } catch (err) {
          sendJson(res, 500, { error: err.message || 'Auth request failed' });
        }
      });
    },
  };
}
