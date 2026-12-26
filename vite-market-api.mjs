import { loadEnv } from './backend/api/load-env.mjs';
import {
  handleMarketCandles,
  getMarketCandlesDepsFromEnv,
} from './backend/api/market-candles-handler.mjs';
import { handlePositioning, getPositioningDepsFromEnv } from './backend/api/positioning-handler.mjs';

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (status === 200) res.setHeader('Cache-Control', 'private, max-age=30');
  res.end(JSON.stringify(body));
}

/** Dev middleware: GET /v1/market/candles?symbol=&interval= and /v1/market/positioning?kind=&market= */
export function marketDevApiPlugin() {
  return {
    name: 'finhub-market-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const positioning = pathname === '/v1/market/positioning';
        if (pathname !== '/v1/market/candles' && !positioning) return next();
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        try {
          const env = { ...process.env, ...loadEnv() };
          const result = positioning
            ? await handlePositioning(req, getPositioningDepsFromEnv(env))
            : await handleMarketCandles(req, getMarketCandlesDepsFromEnv(env));
          sendJson(res, result.status, result.body);
        } catch (err) {
          sendJson(res, 500, { error: err.message || 'Candle request failed' });
        }
      });
    },
  };
}
