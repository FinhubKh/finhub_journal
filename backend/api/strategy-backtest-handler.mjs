/**
 * Strategy Lab auto-backtest:
 *   POST /v1/strategy-backtest  — queue MT5 Strategy Tester job on the bridge
 *   GET  /v1/strategy-backtest  — poll job + row status
 */
import { verifySupabaseUser, readJsonBody } from './api-shared.mjs';
import { consumeRateLimit } from './rate-limit.mjs';
import { supabaseHeaders } from './trade-sync-shared.mjs';

const BRIDGE_OFFLINE_MSG =
  'MetaTrader bridge is temporarily offline. Please try again in a few minutes.';
const BRIDGE_AUTH_MSG =
  'Could not authorize the MetaTrader bridge. Please contact support if this keeps happening.';
const BRIDGE_BUSY_MSG =
  'MetaTrader bridge is busy right now. Please try again shortly.';

const TIMEFRAMES = new Set(['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1']);

function bearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function bridgeErrorMessage(status, detailText) {
  const detail = String(detailText || '');
  if (
    status === 521
    || status === 522
    || status === 523
    || status === 524
    || /\berror code:\s*52[1-4]\b/i.test(detail)
  ) {
    return BRIDGE_OFFLINE_MSG;
  }
  if (status === 401 || status === 403) return BRIDGE_AUTH_MSG;
  if (status === 429 || status === 503) return BRIDGE_BUSY_MSG;
  return BRIDGE_OFFLINE_MSG;
}

function ymd(value) {
  const s = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return s;
}

export async function handleQueueStrategyBacktest(req, {
  supabaseUrl, anonKey, serviceKey, bridgeUrl, bridgeServiceToken,
}) {
  const auth = await verifySupabaseUser({ supabaseUrl, anonKey, accessToken: bearerToken(req) });
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }

  const rl = consumeRateLimit(`strategy-backtest:${auth.user.id}`, { limit: 12, windowMs: 60 * 60 * 1000 });
  if (!rl.ok) {
    return { status: rl.status, body: { error: rl.error }, headers: { 'Retry-After': String(rl.retryAfterSec) } };
  }

  if (!bridgeUrl || !bridgeServiceToken) {
    return { status: 503, body: { error: BRIDGE_OFFLINE_MSG } };
  }

  let body;
  try {
    body = req.body && typeof req.body === 'object' ? req.body : await readJsonBody(req);
  } catch {
    return { status: 400, body: { error: 'Invalid JSON body' } };
  }

  const backtestId = String(body?.backtest_id || '').trim();
  const eaPath = String(body?.ea_storage_path || '').trim();
  const symbol = String(body?.symbol || '').trim().toUpperCase();
  const timeframe = String(body?.timeframe || 'H1').trim().toUpperCase();
  const deposit = Number(body?.deposit);
  const fromDate = ymd(body?.from_date);
  const toDate = ymd(body?.to_date);

  if (!backtestId) return { status: 400, body: { error: 'backtest_id is required' } };
  if (!eaPath) return { status: 400, body: { error: 'ea_storage_path is required' } };
  if (!symbol) return { status: 400, body: { error: 'symbol is required' } };
  if (!TIMEFRAMES.has(timeframe)) {
    return { status: 400, body: { error: 'timeframe must be one of M1,M5,M15,M30,H1,H4,D1' } };
  }
  if (!Number.isFinite(deposit) || deposit < 100) {
    return { status: 400, body: { error: 'deposit must be at least 100' } };
  }
  if (!fromDate || !toDate || fromDate >= toDate) {
    return { status: 400, body: { error: 'from_date and to_date must be YYYY-MM-DD with from < to' } };
  }
  // Path must be {user_id}/{backtest_id}/...
  const parts = eaPath.split('/').filter(Boolean);
  if (parts.length < 3 || parts[0] !== auth.user.id || parts[1] !== backtestId) {
    return { status: 400, body: { error: 'Invalid EA storage path' } };
  }

  const rowRes = await fetch(
    `${supabaseUrl}/rest/v1/strategy_backtests?select=id,user_id,auto_status&id=eq.${encodeURIComponent(backtestId)}&user_id=eq.${encodeURIComponent(auth.user.id)}&limit=1`,
    { headers: supabaseHeaders(serviceKey) },
  );
  if (!rowRes.ok) {
    return { status: 500, body: { error: 'Failed to load strategy' } };
  }
  const rows = await rowRes.json();
  const row = rows[0];
  if (!row) return { status: 404, body: { error: 'Strategy not found' } };
  if (row.auto_status === 'queued' || row.auto_status === 'running') {
    return { status: 409, body: { error: 'A backtest is already running for this strategy' } };
  }

  const autoParams = {
    symbol,
    timeframe,
    deposit,
    from_date: fromDate,
    to_date: toDate,
    ea_name: parts[parts.length - 1],
  };

  const patchRes = await fetch(
    `${supabaseUrl}/rest/v1/strategy_backtests?id=eq.${encodeURIComponent(backtestId)}&user_id=eq.${encodeURIComponent(auth.user.id)}`,
    {
      method: 'PATCH',
      headers: { ...supabaseHeaders(serviceKey), Prefer: 'return=minimal' },
      body: JSON.stringify({
        auto_status: 'queued',
        auto_error: null,
        auto_job_id: null,
        ea_storage_path: eaPath,
        auto_params: autoParams,
      }),
    },
  );
  if (!patchRes.ok) {
    return { status: 500, body: { error: 'Failed to mark strategy as queued' } };
  }

  let bridgeRes;
  try {
    bridgeRes = await fetch(`${bridgeUrl}/jobs/backtest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-token': bridgeServiceToken,
      },
      body: JSON.stringify({
        backtest_id: backtestId,
        user_id: auth.user.id,
        ea_storage_path: eaPath,
        symbol,
        timeframe,
        deposit,
        from_date: fromDate,
        to_date: toDate,
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    await fetch(
      `${supabaseUrl}/rest/v1/strategy_backtests?id=eq.${encodeURIComponent(backtestId)}`,
      {
        method: 'PATCH',
        headers: { ...supabaseHeaders(serviceKey), Prefer: 'return=minimal' },
        body: JSON.stringify({ auto_status: 'error', auto_error: BRIDGE_OFFLINE_MSG }),
      },
    );
    return { status: 502, body: { error: BRIDGE_OFFLINE_MSG } };
  }

  if (!bridgeRes.ok) {
    const detail = await bridgeRes.text().catch(() => '');
    const msg = bridgeErrorMessage(bridgeRes.status, detail);
    await fetch(
      `${supabaseUrl}/rest/v1/strategy_backtests?id=eq.${encodeURIComponent(backtestId)}`,
      {
        method: 'PATCH',
        headers: { ...supabaseHeaders(serviceKey), Prefer: 'return=minimal' },
        body: JSON.stringify({ auto_status: 'error', auto_error: msg }),
      },
    );
    return {
      status: 502,
      body: {
        error: msg,
        bridge_status: bridgeRes.status,
      },
    };
  }

  const bridgeBody = await bridgeRes.json().catch(() => ({}));
  const jobId = bridgeBody.job_id || null;
  if (jobId) {
    await fetch(
      `${supabaseUrl}/rest/v1/strategy_backtests?id=eq.${encodeURIComponent(backtestId)}`,
      {
        method: 'PATCH',
        headers: { ...supabaseHeaders(serviceKey), Prefer: 'return=minimal' },
        body: JSON.stringify({ auto_job_id: jobId }),
      },
    );
  }

  return {
    status: 202,
    body: {
      ok: true,
      backtest_id: backtestId,
      job_id: jobId,
      status: 'queued',
    },
  };
}

export async function handleStrategyBacktestStatus(req, {
  supabaseUrl, anonKey, serviceKey, bridgeUrl, bridgeServiceToken,
}) {
  const auth = await verifySupabaseUser({ supabaseUrl, anonKey, accessToken: bearerToken(req) });
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }

  const backtestId = String(req.query?.backtest_id || '').trim();
  // Ignore client job_id — only poll the job stored on this owned backtest row (IDOR guard).
  if (!backtestId) return { status: 400, body: { error: 'backtest_id is required' } };

  const rowRes = await fetch(
    `${supabaseUrl}/rest/v1/strategy_backtests?select=id,auto_status,auto_error,auto_job_id,auto_params,trade_count,total_pnl,report_symbol,range_from,range_to&id=eq.${encodeURIComponent(backtestId)}&user_id=eq.${encodeURIComponent(auth.user.id)}&limit=1`,
    { headers: supabaseHeaders(serviceKey) },
  );
  if (!rowRes.ok) {
    return { status: 500, body: { error: 'Failed to load strategy' } };
  }
  const rows = await rowRes.json();
  const row = rows[0];
  if (!row) return { status: 404, body: { error: 'Strategy not found' } };

  let bridge = null;
  const lookupJob = row.auto_job_id;
  if (lookupJob && bridgeUrl && bridgeServiceToken) {
    try {
      const bridgeRes = await fetch(`${bridgeUrl}/jobs/${encodeURIComponent(lookupJob)}/result`, {
        headers: { 'x-bridge-token': bridgeServiceToken },
        signal: AbortSignal.timeout(10000),
      });
      if (bridgeRes.ok) {
        bridge = await bridgeRes.json().catch(() => null);
      }
    } catch {
      bridge = null;
    }
  }

  return {
    status: 200,
    body: {
      backtest_id: backtestId,
      auto_status: row.auto_status || 'idle',
      auto_error: row.auto_error || null,
      auto_job_id: row.auto_job_id || null,
      auto_params: row.auto_params || null,
      trade_count: row.trade_count,
      total_pnl: row.total_pnl,
      report_symbol: row.report_symbol,
      range_from: row.range_from,
      range_to: row.range_to,
      bridge,
    },
  };
}

export function getStrategyBacktestDepsFromEnv(env) {
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    bridgeUrl: (env.MT5_BRIDGE_URL || '').replace(/\/$/, ''),
    bridgeServiceToken: env.BRIDGE_SERVICE_TOKEN,
  };
}
