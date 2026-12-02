import {
  handleMarketCandles,
  getMarketCandlesDepsFromEnv,
} from './backend/api/market-candles-handler.mjs';

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (status === 200) res.setHeader('Cache-Control', 'private, max-age=30');
  res.end(JSON.stringify(body));
}

/** Dev middleware: GET /v1/market/candles?symbol=&interval= */
export function marketDevApiPlugin() {
  return {
    name: 'finhub-market-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        if (pathname !== '/v1/market/candles') return next();
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        try {
          const result = await handleMarketCandles(req, getMarketCandlesDepsFromEnv(process.env));
          sendJson(res, result.status, result.body);
        } catch (err) {
          sendJson(res, 500, { error: err.message || 'Candle request failed' });
        }
      });
    },
  };
}
