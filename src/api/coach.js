/** AI Coach: debriefs and settings over PostgREST (RLS), writing and chat via the coach Edge Function. */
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
    // The coach function sends `error: '<code>'`; PostgREST sends `code: '<SQLSTATE or PGRST…>'`.
    err.code = body?.error || body?.code;
    err.status = res.status;
    throw err;
  }
  return body;
}

/** A 200 answer that carries the stored row; anything else (an empty or odd body) is a failure, not a result. */
const hasDebrief = (body) => Boolean(body) && typeof body.debrief === 'object' && body.debrief !== null;

function rest(path, init = {}) {
  return authFetch(`${REST}/${path}`, { ...init, headers: { ...authHeaders(getToken()), ...(init.headers || {}) } });
}

function fn(path, init = {}) {
  return authFetch(`${FN}/${path}`, { ...init, headers: { ...authHeaders(getToken()), ...(init.headers || {}) } });
}

export async function listDebriefs({ accountId, kind, before = null, limit = 10 }) {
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

/** One debrief by id (the page polls the newest one while it is being written), or null. */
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

/** Writes a pending debrief now. Resolves to the stored row (the same shape as listDebriefs). */
export async function generateDebrief(debriefId) {
  const body = await parse(await fn('generate', { method: 'POST', body: JSON.stringify({ debriefId }) }), 'AI Advisor could not write this debrief');
  if (!hasDebrief(body)) throw new Error('AI Advisor could not write this debrief');
  return body.debrief;
}

/** { limit, used, left, resets_at } for the signed-in trader (coach_credits()). */
export async function getCoachCredits() {
  return parse(await rest('rpc/coach_credits', { method: 'POST', body: '{}' }), 'Could not load AI Advisor credits');
}

/** The account's trading days in the last 90 days, newest first: [{ day, trades, debrief_status }]. */
export async function getTradeDays(accountId) {
  return parse(
    await rest('rpc/coach_trade_days', { method: 'POST', body: JSON.stringify({ p_account_id: accountId }) }),
    'Could not load your trading days',
  );
}

/** The account's daily debrief for one day, or null. */
export async function getDailyDebrief(accountId, day) {
  const p = new URLSearchParams({
    select: DEBRIEF_COLUMNS, account_id: `eq.${accountId}`, kind: 'eq.daily', period_start: `eq.${day}`, limit: '1',
  });
  const rows = await parse(await rest(`coach_debriefs?${p}`), 'Could not load the debrief');
  return rows[0] || null;
}

/**
 * Spends one credit and writes that day's daily debrief now.
 * Resolves to { debrief, credits: { left, refunded } }. A refusal throws with .code
 * (no_credits, busy, bad_day, coach_off, not_found) and .credits ({ left }) when the server sent it.
 */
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

export async function loadCoachThread({ accountId, debriefId = null }) {
  const p = new URLSearchParams({ accountId });
  if (debriefId) p.append('debriefId', debriefId);
  const body = await parse(await fn(`chat?${p}`), 'Could not load the chat');
  return body.messages || [];
}

export async function sendCoachMessage({ accountId, debriefId = null, message }) {
  const body = await parse(
    await fn('chat', { method: 'POST', body: JSON.stringify({ accountId, debriefId, message }) }),
    'AI Advisor could not answer',
  );
  return body.reply;
}

/** The caller's settings, or null before they first turn the coach on. */
export async function getCoachSettings() {
  const rows = await parse(await rest('coach_settings?select=enabled,language,timezone&limit=1'), 'Could not load AI Advisor settings');
  return rows[0] || null;
}

/** Upserts the caller's settings row. Sends only the fields given (an undefined one is left out of the JSON), so an existing row keeps the rest. */
export async function saveCoachSettings({ enabled, language, timezone }) {
  const rows = await parse(await rest('coach_settings?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ user_id: getUserId(), enabled, language, timezone }),
  }), 'Could not save AI Advisor settings');
  return rows[0];
}

/** Deterministic Pre-Session Game Plan for today (weekday edge, news blackouts, focus rule). */
export async function getPreSessionBrief(accountId) {
  const p = new URLSearchParams({ accountId });
  const body = await parse(await fn(`brief?${p}`), 'Could not load pre-session brief');
  return body.brief || null;
}

/** Deterministic Playbook & Multi-Period Audit (range: month | 30d | 90d | all). */
export async function getPlaybookAudit(accountId, range = '90d') {
  const p = new URLSearchParams({ accountId, range });
  const body = await parse(await fn(`playbook?${p}`), 'Could not load playbook audit');
  return body.audit || null;
}

/** On-demand AI Executive Memo grounded in the Playbook & Multi-Period Audit. */
export async function generatePlaybookMemo(accountId, range = '90d') {
  const body = await parse(
    await fn('playbook', { method: 'POST', body: JSON.stringify({ accountId, range }) }),
    'AI Advisor could not generate executive audit',
  );
  return body;
}
