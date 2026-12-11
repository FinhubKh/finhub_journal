/**
 * Coach Edge Function routes (spec: "Edge Function `coach`"). Platform pieces (database,
 * user lookup, SEA-LION) are injected so this file runs under Vitest as well as Deno.
 */
import { secretMatches } from '../markets/secret.js';
import { answerChat as defaultAnswerChat } from './chat.js';
import { generateDebrief } from './debrief.js';

export const THREAD_LIMIT = 50;
const DEFAULT_SETTINGS = { language: 'en', timezone: 'Asia/Phnom_Penh' };

const notFound = { status: 404, body: { error: 'not_found' } };
const unauthorized = { status: 401, body: { error: 'Unauthorized' } };

async function readJson(req) {
  try {
    return (await req.json()) || {};
  } catch {
    return {};
  }
}

async function settingsFor(deps, userId) {
  return { ...DEFAULT_SETTINGS, ...((await deps.db.getSettings(userId)) || {}) };
}

async function runOne(row, deps) {
  const settings = await settingsFor(deps, row.user_id);
  const update = await generateDebrief(row, deps.makeGenerateDeps(row, settings), deps.now ? deps.now() : new Date());
  await deps.db.saveDebrief(row.id, update);
  return { ...row, ...update };
}

export async function handleCoachRequest(req, deps) {
  if (!deps.enabled) return { status: 503, body: { error: 'coach_disabled' } };
  const url = new URL(req.url);
  const route = url.pathname.split('/').filter(Boolean).pop();

  if (route === 'run' && req.method === 'POST') {
    if (!secretMatches(req.headers.get('x-sync-secret'), deps.syncSecret)) return unauthorized;
    const rows = await deps.db.claimNext(1);
    const results = [];
    for (const row of rows) {
      const done = await runOne(row, deps);
      results.push({ id: done.id, status: done.status });
    }
    return { status: 200, body: { processed: results.length, results } };
  }

  const user = await deps.getUser(req);
  if (!user) return unauthorized;

  if (route === 'generate' && req.method === 'POST') {
    const { debriefId } = await readJson(req);
    if (!debriefId) return { status: 400, body: { error: 'debriefId_required' } };
    const claimed = await deps.db.claimOne(debriefId, user.id);
    if (claimed) return { status: 200, body: { debrief: await runOne(claimed, deps) } };
    const existing = await deps.db.getDebrief(debriefId);
    if (!existing || existing.user_id !== user.id) return notFound;
    return { status: 200, body: { debrief: existing } };
  }

  if (route === 'chat') {
    const isPost = req.method === 'POST';
    const body = isPost ? await readJson(req) : {};
    const accountId = isPost ? body.accountId : url.searchParams.get('accountId');
    const debriefId = (isPost ? body.debriefId : url.searchParams.get('debriefId')) || null;
    if (!accountId) return { status: 400, body: { error: 'accountId_required' } };
    const account = await deps.db.getAccount(accountId);
    if (!account || account.user_id !== user.id) return notFound;
    let threadDebrief = null;
    if (debriefId) {
      threadDebrief = await deps.db.getDebrief(debriefId);
      if (!threadDebrief || threadDebrief.user_id !== user.id || threadDebrief.account_id !== accountId) return notFound;
    }

    if (!isPost) {
      return { status: 200, body: { messages: await deps.db.listThread(user.id, accountId, debriefId, THREAD_LIMIT) } };
    }
    const settings = await settingsFor(deps, user.id);
    const answer = deps.answerChat || defaultAnswerChat;
    return answer(
      { message: body.message, language: settings.language, threadDebrief },
      deps.makeChatDeps(user, accountId, debriefId, settings),
    );
  }

  return notFound;
}
