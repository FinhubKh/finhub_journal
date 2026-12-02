import { handleCorsPreflight, applyCors } from '../_cors.js';
import { handleSaveInvestorCredentials, getInvestorCredentialsDepsFromEnv } from '../../backend/api/investor-credentials-handler.mjs';
import { handleTriggerInvestorSync, getInvestorSyncDepsFromEnv } from '../../backend/api/investor-sync-handler.mjs';
import { handleBridgeSync, getBridgeSyncDepsFromEnv } from '../../backend/api/bridge-sync-handler.mjs';
import {
  handleConnectInvestorCredentials,
  handleInvestorVerifyStatus,
  getInvestorConnectDepsFromEnv,
} from '../../backend/api/investor-connect-handler.mjs';
import {
  handleQueueStrategyBacktest,
  handleStrategyBacktestStatus,
  getStrategyBacktestDepsFromEnv,
} from '../../backend/api/strategy-backtest-handler.mjs';

export const config = {
  maxDuration: 30,
};

function sendResult(res, result) {
  if (result?.headers) {
    for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
  }
  res.status(result.status).json(result.body);
}

function resolveRoute(req) {
  const fromQuery = String(req.query?.route || '').trim();
  if (fromQuery) return fromQuery;

  const url = String(req.url || '');
  if (url.includes('investor-connect')) return 'investor-connect';
  if (url.includes('investor-verify')) return 'investor-verify';
  if (url.includes('investor-credentials')) return 'investor-credentials';
  if (url.includes('investor-sync')) return 'investor-sync';
  if (url.includes('strategy-backtest')) return 'strategy-backtest';
  if (url.includes('bridge')) return 'bridge-sync';
  return '';
}

function connectDepsReady(deps) {
  return Boolean(
    deps.supabaseUrl
    && deps.anonKey
    && deps.serviceKey
    && deps.encryptionKey
    && deps.bridgeUrl
    && deps.bridgeServiceToken,
  );
}

export default async function handler(req, res) {
  if (handleCorsPreflight(req, res)) return;
  applyCors(req, res);

  const route = resolveRoute(req);

  try {
    if (route === 'bridge-sync') {
      if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const deps = getBridgeSyncDepsFromEnv(process.env);
      if (!deps.supabaseUrl || !deps.serviceKey || !deps.bridgeServiceToken) {
        res.status(500).json({ error: 'Bridge sync service is not configured' });
        return;
      }
      const result = await handleBridgeSync(req, deps);
      sendResult(res, result);
      return;
    }

    if (route === 'investor-credentials') {
      if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const deps = getInvestorCredentialsDepsFromEnv(process.env);
      if (!deps.supabaseUrl || !deps.anonKey || !deps.serviceKey || !deps.encryptionKey) {
        res.status(500).json({ error: 'Investor credentials service is not configured' });
        return;
      }
      const result = await handleSaveInvestorCredentials(req, deps);
      sendResult(res, result);
      return;
    }

    if (route === 'investor-sync') {
      if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const deps = getInvestorSyncDepsFromEnv(process.env);
      if (
        !deps.supabaseUrl
        || !deps.anonKey
        || !deps.serviceKey
        || !deps.bridgeUrl
        || !deps.bridgeServiceToken
      ) {
        res.status(500).json({ error: 'Investor sync service is not configured' });
        return;
      }
      const result = await handleTriggerInvestorSync(req, deps);
      sendResult(res, result);
      return;
    }

    if (route === 'investor-connect') {
      if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const deps = getInvestorConnectDepsFromEnv(process.env);
      if (!connectDepsReady(deps)) {
        res.status(500).json({ error: 'Investor connect service is not configured' });
        return;
      }
      const result = await handleConnectInvestorCredentials(req, deps);
      sendResult(res, result);
      return;
    }

    if (route === 'investor-verify') {
      if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const deps = getInvestorConnectDepsFromEnv(process.env);
      if (!connectDepsReady(deps)) {
        res.status(500).json({ error: 'Investor verify service is not configured' });
        return;
      }
      const result = await handleInvestorVerifyStatus(req, deps);
      sendResult(res, result);
      return;
    }

    if (route === 'strategy-backtest') {
      const deps = getStrategyBacktestDepsFromEnv(process.env);
      if (
        !deps.supabaseUrl
        || !deps.anonKey
        || !deps.serviceKey
        || !deps.bridgeUrl
        || !deps.bridgeServiceToken
      ) {
        res.status(500).json({ error: 'Strategy backtest service is not configured' });
        return;
      }
      if (req.method === 'POST') {
        const result = await handleQueueStrategyBacktest(req, deps);
        sendResult(res, result);
        return;
      }
      if (req.method === 'GET') {
        req.query = {
          ...(req.query || {}),
          backtest_id: req.query?.backtest_id || '',
          job_id: req.query?.job_id || '',
        };
        const result = await handleStrategyBacktestStatus(req, deps);
        sendResult(res, result);
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    res.status(404).json({ error: 'Unknown MT5 bridge route' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'MT5 bridge request failed' });
  }
}
