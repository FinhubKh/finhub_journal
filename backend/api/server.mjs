#!/usr/bin/env node
/**
 * FinhubKH local API — investor-bridge, investor-credential and AI routes for dev.
 * Supabase service keys stay server-side.
 *
 * Usage: npm run api:dev
 */
import { createServer } from 'http';
import { loadEnv } from './load-env.mjs';
import {
  handlePerformanceInsights,
  handlePerformanceReport,
  handlePerformanceAnalyze,
  handlePerformanceChat,
  handlePerformanceStats,
  handleListPerformanceReports,
  handleDeletePerformanceReport,
  handleGetChatHistory,
  handleClearChatHistory,
} from './ai-performance-handler.mjs';
import { handleSaveInvestorCredentials } from './investor-credentials-handler.mjs';
import { handleTriggerInvestorSync } from './investor-sync-handler.mjs';
import { handleBridgeSync } from './bridge-sync-handler.mjs';
import {
  handleConnectInvestorCredentials,
  handleInvestorVerifyStatus,
} from './investor-connect-handler.mjs';
import {
  handleQueueStrategyBacktest,
  handleStrategyBacktestStatus,
} from './strategy-backtest-handler.mjs';
import {
  handleMarketCandles,
  getMarketCandlesDepsFromEnv,
} from './market-candles-handler.mjs';
import {
  handlePositioning,
  getPositioningDepsFromEnv,
} from './positioning-handler.mjs';

const env = loadEnv();
const supabaseUrl = env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = env.VITE_SUPABASE_ANON_KEY;
const sealionApiKey = (env.SEALION_API_KEY || '').trim();
const sealionModel = (env.SEALION_MODEL || '').trim() || undefined;
const port = Number(env.API_PORT || env.EA_API_PORT || 8787);
const encryptionKey = env.INVESTOR_CRED_ENCRYPTION_KEY;
const bridgeUrl = (env.MT5_BRIDGE_URL || '').replace(/\/$/, '');
const bridgeServiceToken = env.BRIDGE_SERVICE_TOKEN;

if (!supabaseUrl || !serviceKey) {
  console.error('Set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

function sendJson(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...extraHeaders });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (url.pathname === '/v1/market/candles') {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }
    const result = await handleMarketCandles(req, getMarketCandlesDepsFromEnv({ ...process.env, ...env }));
    sendJson(res, result.status, result.body, result.status === 200 ? { 'Cache-Control': 'private, max-age=30' } : {});
    return;
  }

  if (url.pathname === '/v1/market/positioning') {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }
    const result = await handlePositioning(req, getPositioningDepsFromEnv({ ...process.env, ...env }));
    sendJson(res, result.status, result.body, result.status === 200 ? { 'Cache-Control': 'private, max-age=30' } : {});
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/bridge/sync') {
    const body = await readBody(req);
    req.body = body || {};
    const result = await handleBridgeSync(req, { supabaseUrl, serviceKey, bridgeServiceToken });
    sendJson(res, result.status, result.body);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/investor-credentials') {
    const body = await readBody(req);
    req.body = body || {};
    const result = await handleSaveInvestorCredentials(req, { supabaseUrl, anonKey, serviceKey, encryptionKey });
    sendJson(res, result.status, result.body);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/investor-connect') {
    const body = await readBody(req);
    req.body = body || {};
    const result = await handleConnectInvestorCredentials(req, {
      supabaseUrl, anonKey, serviceKey, encryptionKey, bridgeUrl, bridgeServiceToken,
    });
    sendJson(res, result.status, result.body);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/v1/investor-verify') {
    req.query = {
      job_id: url.searchParams.get('job_id') || '',
      trading_account_id: url.searchParams.get('trading_account_id') || '',
    };
    const result = await handleInvestorVerifyStatus(req, {
      supabaseUrl, anonKey, serviceKey, encryptionKey, bridgeUrl, bridgeServiceToken,
    });
    sendJson(res, result.status, result.body);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/investor-sync') {
    const body = await readBody(req);
    req.body = body || {};
    const result = await handleTriggerInvestorSync(req, {
      supabaseUrl, anonKey, serviceKey, bridgeUrl, bridgeServiceToken,
    });
    sendJson(res, result.status, result.body);
    return;
  }

  if (url.pathname === '/v1/strategy-backtest') {
    const deps = { supabaseUrl, anonKey, serviceKey, bridgeUrl, bridgeServiceToken };
    if (!supabaseUrl || !anonKey || !serviceKey || !bridgeUrl || !bridgeServiceToken) {
      sendJson(res, 500, { error: 'Strategy backtest service is not configured' });
      return;
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      req.body = body || {};
      const result = await handleQueueStrategyBacktest(req, deps);
      sendJson(res, result.status, result.body);
      return;
    }
    if (req.method === 'GET') {
      req.query = {
        backtest_id: url.searchParams.get('backtest_id') || '',
        job_id: url.searchParams.get('job_id') || '',
      };
      const result = await handleStrategyBacktestStatus(req, deps);
      sendJson(res, result.status, result.body);
      return;
    }
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  if (url.pathname.startsWith('/v1/ai/performance/')) {
    if (!anonKey) {
      sendJson(res, 500, { error: 'Supabase anon key is not configured' });
      return;
    }
    const deps = {
      supabaseUrl,
      anonKey,
      sealionApiKey,
      model: sealionModel,
      embedFunctionSecret: (env.EMBED_FUNCTION_SECRET || '').trim(),
    };
    if (['POST'].includes(req.method) && !['/v1/ai/performance/reports', '/v1/ai/performance/chat/history'].includes(url.pathname)) {
      const body = await readBody(req);
      req.body = body || {};
    }

    let result;
    if (url.pathname === '/v1/ai/performance/insights' && req.method === 'POST') {
      result = await handlePerformanceInsights(req, deps);
    } else if (url.pathname === '/v1/ai/performance/report' && req.method === 'POST') {
      result = await handlePerformanceReport(req, deps);
    } else if (url.pathname === '/v1/ai/performance/analyze' && req.method === 'POST') {
      result = await handlePerformanceAnalyze(req, deps);
    } else if (url.pathname === '/v1/ai/performance/chat' && req.method === 'POST') {
      result = await handlePerformanceChat(req, deps);
    } else if (url.pathname === '/v1/ai/performance/stats' && req.method === 'POST') {
      result = await handlePerformanceStats(req, deps);
    } else if (url.pathname === '/v1/ai/performance/reports' && req.method === 'GET') {
      result = await handleListPerformanceReports(req, deps);
    } else if (url.pathname === '/v1/ai/performance/reports' && req.method === 'DELETE') {
      const body = await readBody(req);
      req.body = body || {};
      result = await handleDeletePerformanceReport(req, deps);
    } else if (url.pathname === '/v1/ai/performance/chat/history' && req.method === 'GET') {
      result = await handleGetChatHistory(req, deps);
    } else if (url.pathname === '/v1/ai/performance/chat/history' && req.method === 'DELETE') {
      result = await handleClearChatHistory(req, deps);
    } else {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }
    sendJson(res, result.status, result.body);
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(port, () => {
  console.log(`FinhubKH API listening on http://localhost:${port}`);
});
