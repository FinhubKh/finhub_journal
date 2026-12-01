import { authFetch, getToken, getUserId, SUPABASE_URL, SUPABASE_ANON_KEY } from './auth';

function resolveApiBase() {
  if (import.meta.env.VITE_AI_API_URL) {
    return import.meta.env.VITE_AI_API_URL.replace(/\/$/, '');
  }
  return '';
}

const API_BASE = resolveApiBase();

async function parseJson(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body;
}

/** Upload an EA into strategy-eas at {userId}/{backtestId}/{fileName}. */
export async function uploadStrategyEa(backtestId, file) {
  const uid = getUserId();
  if (!uid) throw new Error('Not signed in');
  const safeName = String(file?.name || 'expert.ex5').replace(/[^\w.\-]+/g, '_');
  const path = `${uid}/${backtestId}/${safeName}`;
  const res = await authFetch(
    `${SUPABASE_URL}/storage/v1/object/strategy-eas/${path}`,
    {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${getToken()}`,
        'Content-Type': 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: file,
    },
  );
  if (!res.ok) {
    let msg = 'Could not upload EA file.';
    try {
      const body = await res.json();
      msg = body?.message || body?.error || msg;
    } catch {
      /* keep */
    }
    throw new Error(msg);
  }
  return path;
}

export async function queueStrategyBacktest({
  backtestId,
  eaStoragePath,
  symbol,
  timeframe,
  deposit,
  fromDate,
  toDate,
}) {
  const res = await authFetch(`${API_BASE}/v1/strategy-backtest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
    },
    body: JSON.stringify({
      backtest_id: backtestId,
      ea_storage_path: eaStoragePath,
      symbol,
      timeframe,
      deposit,
      from_date: fromDate,
      to_date: toDate,
    }),
  });
  return parseJson(res);
}

export async function getStrategyBacktestStatus({ backtestId, jobId }) {
  const qs = new URLSearchParams({ backtest_id: backtestId });
  if (jobId) qs.set('job_id', jobId);
  const res = await authFetch(`${API_BASE}/v1/strategy-backtest?${qs.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  return parseJson(res);
}

export async function waitForStrategyBacktest(params, { signal, onTick } = {}) {
  const started = await queueStrategyBacktest(params);
  const backtestId = params.backtestId;
  const jobId = started.job_id;
  for (let i = 0; i < 360; i += 1) {
    if (signal?.aborted) throw new Error('Cancelled');
    const status = await getStrategyBacktestStatus({ backtestId, jobId });
    onTick?.(status);
    const s = status.auto_status;
    if (s === 'done') return status;
    if (s === 'error') throw new Error(status.auto_error || 'Backtest failed');
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Backtest timed out — check Strategy Lab again in a few minutes.');
}
