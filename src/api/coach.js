/** AI Advisor: debriefs & settings over PostgREST (RLS); streaming Copilot, threads & audits via coach Edge Function. */
import { SUPABASE_URL, authFetch, authHeaders, getToken, getUserId } from './auth';
import { TRADE_SELECT } from './index';

const FN = `${SUPABASE_URL}/functions/v1/coach`;
const REST = `${SUPABASE_URL}/rest/v1`;
const DEBRIEF_COLUMNS = 'id,account_id,kind,period_start,period_end,status,grade,content,stats_snapshot,attempts,error,seen_at,created_at,updated_at';

async function parse(res, fallback) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `${fallback} (${res.status})`);
    err.code = body?.error || body?.code;
    err.status = res.status;
    throw err;
  }
  return body;
}

const hasDebrief = (body) => Boolean(body) && typeof body.debrief === 'object' && body.debrief !== null;

function rest(path, init = {}) {
  return authFetch(`${REST}/${path}`, { ...init, headers: { ...authHeaders(getToken()), ...(init.headers || {}) } });
}

function fn(path, init = {}) {
  return authFetch(`${FN}/${path}`, { ...init, headers: { ...authHeaders(getToken()), ...(init.headers || {}) } });
}

export async function listDebriefs({ accountId, kind, before = null, limit = 20 }) {
  const p = new URLSearchParams({
    select: DEBRIEF_COLUMNS,
    account_id: `eq.${accountId}`,
    kind: `eq.${kind}`,
    order: 'period_start.desc',
    limit: String(limit),
  });
  if (before) p.append('period_start', `lt.${before}`);
  return parse(await rest(`coach_debriefs?${p}`), 'Could not load debriefs');
}

export async function getDebrief(id) {
  const p = new URLSearchParams({ select: DEBRIEF_COLUMNS, id: `eq.${id}`, limit: '1' });
  const rows = await parse(await rest(`coach_debriefs?${p}`), 'Could not load the debrief');
  return rows[0] || null;
}

export async function latestReadyDebrief(accountId) {
  const p = new URLSearchParams({
    select: DEBRIEF_COLUMNS,
    account_id: `eq.${accountId}`,
    status: 'eq.ready',
    order: 'period_end.desc,kind.asc',
    limit: '1',
  });
  const rows = await parse(await rest(`coach_debriefs?${p}`), 'Could not load the AI Advisor debrief');
  return rows[0] || null;
}

export async function hasUnreadDebrief(accountId) {
  const p = new URLSearchParams({ select: 'id', account_id: `eq.${accountId}`, status: 'eq.ready', seen_at: 'is.null', limit: '1' });
  const rows = await parse(await rest(`coach_debriefs?${p}`), 'Could not check debriefs');
  return rows.length > 0;
}

export async function markDebriefSeen(id) {
  await parse(await rest('rpc/mark_coach_debrief_seen', { method: 'POST', body: JSON.stringify({ p_id: id }) }), 'Could not mark seen');
}

export async function getTradesByIds(ids) {
  if (!ids?.length) return [];
  const p = new URLSearchParams({ select: TRADE_SELECT, id: `in.(${ids.join(',')})` });
  return parse(await rest(`trades?${p}`), 'Could not load trades');
}

export async function generateDebrief(debriefId) {
  const body = await parse(await fn('generate', { method: 'POST', body: JSON.stringify({ debriefId }) }), 'AI Advisor could not write this debrief');
  if (!hasDebrief(body)) throw new Error('AI Advisor could not write this debrief');
  return body.debrief;
}

export async function getCoachCredits() {
  return parse(await rest('rpc/coach_credits', { method: 'POST', body: '{}' }), 'Could not load AI Advisor credits');
}

export async function getTradeDays(accountId) {
  return parse(
    await rest('rpc/coach_trade_days', { method: 'POST', body: JSON.stringify({ p_account_id: accountId }) }),
    'Could not load your trading days',
  );
}

export async function getDailyDebrief(accountId, day) {
  const p = new URLSearchParams({
    select: DEBRIEF_COLUMNS, account_id: `eq.${accountId}`, kind: 'eq.daily', period_start: `eq.${day}`, limit: '1',
  });
  const rows = await parse(await rest(`coach_debriefs?${p}`), 'Could not load the debrief');
  return rows[0] || null;
}

export async function analyzeDay(accountId, day) {
  const res = await fn('analyze', { method: 'POST', body: JSON.stringify({ accountId, day }) });
  let body = null;
  try {
    body = await res.clone().json();
  } catch {
    body = null;
  }
  try {
    const result = await parse(res, 'AI Advisor could not analyze this day');
    if (!hasDebrief(result)) throw new Error('AI Advisor could not analyze this day');
    return result;
  } catch (err) {
    if (body?.credits) err.credits = body.credits;
    throw err;
  }
}

export async function listCoachThreads(accountId) {
  try {
    const p = new URLSearchParams({ accountId });
    const body = await parse(await fn(`threads?${p}`), 'Could not load conversations');
    return Array.isArray(body?.threads) ? body.threads : [];
  } catch {
    // Graceful degradation if an older Edge Function deployment doesn't expose /threads yet.
    return [];
  }
}

export async function deleteCoachThread(threadId) {
  const p = new URLSearchParams({ threadId });
  return parse(await fn(`threads?${p}`, { method: 'DELETE' }), 'Could not delete conversation');
}

export async function renameCoachThread(threadId, title) {
  const body = await parse(
    await fn('threads', { method: 'PATCH', body: JSON.stringify({ threadId, title }) }),
    'Could not rename conversation',
  );
  return body.thread || null;
}

export async function loadCoachThread({ accountId, debriefId = null, threadId = null }) {
  const p = new URLSearchParams({ accountId });
  if (threadId) p.append('threadId', threadId);
  else if (debriefId) p.append('debriefId', debriefId);
  const body = await parse(await fn(`chat?${p}`), 'Could not load the chat');
  return body.messages || [];
}

export async function sendCoachMessage({ accountId, debriefId = null, threadId = null, newThread = false, message }) {
  const body = await parse(
    await fn('chat', { method: 'POST', body: JSON.stringify({ accountId, debriefId, threadId, newThread, message }) }),
    'AI Advisor could not answer',
  );
  return body.reply;
}

/**
 * Stream a Copilot reply over SSE (`POST /coach/chat` with `stream: true`).
 * Calls `onEvent(eventName, payload)` for `thread`, `status`, `tool`, `delta`, `trades`, `done`.
 * Gracefully falls back if the server responds with legacy JSON `{ reply }`.
 */
export async function streamCoachMessage({
  accountId,
  debriefId = null,
  threadId = null,
  newThread = false,
  message,
  signal,
  onEvent,
}) {
  const res = await fn('chat', {
    method: 'POST',
    signal,
    headers: { Accept: 'text/event-stream' },
    body: JSON.stringify({ accountId, debriefId, threadId, newThread, message, stream: true }),
  });

  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    await parse(res, 'AI Advisor could not answer');
  }

  // Fallback for legacy JSON responses (if Edge Function hasn't been redeployed yet)
  if (!ctype.includes('text/event-stream') || !res.body || typeof res.body.getReader !== 'function') {
    const body = await parse(res, 'AI Advisor could not answer');
    if (body?.reply) {
      onEvent?.('delta', { text: body.reply });
      const donePayload = {
        reply: body.reply,
        threadId: body.threadId || threadId || null,
        threadTitle: body.threadTitle || null,
        toolsUsed: body.toolsUsed || [],
        referencedTrades: body.referencedTrades || [],
      };
      onEvent?.('done', donePayload);
      return donePayload;
    }
    const err = new Error('AI Advisor returned an empty reply');
    err.code = 'coach_offline';
    throw err;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalPayload = null;
  let accumulated = '';
  let lastThread = null;
  let lastTrades = [];

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        if (!frame.trim()) continue;
        let eventName = 'message';
        const dataLines = [];
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        let payload;
        try {
          payload = JSON.parse(dataLines.join('\n'));
        } catch {
          continue;
        }
        if (eventName === 'error') {
          const err = new Error(payload?.code || 'AI Advisor could not answer');
          err.code = payload?.code || 'internal_error';
          err.status = payload?.status || 500;
          throw err;
        }
        if (eventName === 'thread' && payload?.thread) lastThread = payload.thread;
        if (eventName === 'delta' && typeof payload?.text === 'string') accumulated += payload.text;
        if (eventName === 'trades' && Array.isArray(payload?.trades)) lastTrades = payload.trades;
        if (eventName === 'done') finalPayload = payload;
        onEvent?.(eventName, payload);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  if (finalPayload) return finalPayload;
  if (accumulated.trim()) {
    return {
      reply: accumulated.trim(),
      threadId: lastThread?.id || threadId || null,
      threadTitle: lastThread?.title || null,
      toolsUsed: [],
      referencedTrades: lastTrades,
    };
  }
  const err = new Error('AI Advisor stopped responding');
  err.code = 'coach_offline';
  throw err;
}

export async function getCoachSettings() {
  const rows = await parse(await rest('coach_settings?select=enabled,language,timezone&limit=1'), 'Could not load AI Advisor settings');
  return rows[0] || null;
}

export async function saveCoachSettings({ enabled, language, timezone }) {
  const rows = await parse(await rest('coach_settings?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ user_id: getUserId(), enabled, language, timezone }),
  }), 'Could not save AI Advisor settings');
  return rows[0];
}

export async function getPreSessionBrief(accountId) {
  const p = new URLSearchParams({ accountId });
  const body = await parse(await fn(`brief?${p}`), 'Could not load pre-session brief');
  return body.brief || null;
}

/** Deterministic Playbook & Multi-Period Audit + any saved AI Executive Memo. */
export async function getPlaybookAudit(accountId, range = '90d') {
  const p = new URLSearchParams({ accountId, range });
  const body = await parse(await fn(`playbook?${p}`), 'Could not load playbook audit');
  return {
    audit: body.audit || null,
    savedMemo: body.savedMemo || null,
    savedAt: body.savedAt || null,
  };
}

/** On-demand AI Executive Memo grounded in the Playbook & Multi-Period Audit (persisted server-side). */
export async function generatePlaybookMemo(accountId, range = '90d') {
  return parse(
    await fn('playbook', { method: 'POST', body: JSON.stringify({ accountId, range }) }),
    'AI Advisor could not generate executive audit',
  );
}
