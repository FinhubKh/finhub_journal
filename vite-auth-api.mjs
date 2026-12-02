import { loadEnv } from './backend/api/load-env.mjs';
import { handleAuthReset, handleAuthSignup } from './backend/api/auth-turnstile-handler.mjs';

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

/** Dev middleware: POST /v1/auth/signup | /v1/auth/reset (Turnstile-gated). */
export function authDevApiPlugin() {
  return {
    name: 'finhub-auth-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const isSignup = pathname === '/v1/auth/signup';
        const isReset = pathname === '/v1/auth/reset';
        if (!isSignup && !isReset) return next();

        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }

        try {
          const env = { ...process.env, ...loadEnv() };
          const result = isSignup
            ? await handleAuthSignup(req, { env })
            : await handleAuthReset(req, { env });
          sendJson(res, result.status, result.body);
        } catch (err) {
          sendJson(res, 500, { error: err.message || 'Auth request failed' });
        }
      });
    },
  };
}
