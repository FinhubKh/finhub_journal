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
const badRequest = { status: 400, body: { error: 'bad_request' } };
const coachOff = { status: 403, body: { error: 'coach_off' } };

// Ids end up in database filters, so anything that is not a plain UUID is refused up front.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);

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

/**
 * Writes one claimed row. `saved` is false when the database refused the update because the claim
 * was lost (the row was reclaimed or already finished by another worker): the result is dropped,
 * so callers must not present `update` as what is stored.
 */
async function runOne(row, deps) {
  const settings = await settingsFor(deps, row.user_id);
  const update = await generateDebrief(row, deps.makeGenerateDeps(row, settings), deps.now ? deps.now() : new Date());
  // Takes the row so the database layer can check the claim is still ours; resolves to true only if a row was updated.
  const saved = (await deps.db.saveDebrief(row, update)) === true;
  return { update, saved };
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
      const { update, saved } = await runOne(row, deps);
      results.push({ id: row.id, status: saved ? update.status : 'lease_lost' });
    }
    return { status: 200, body: { processed: results.length, results } };
  }

  const user = await deps.getUser(req);
  if (!user) return unauthorized;

  if (route === 'generate' && req.method === 'POST') {
    const { debriefId } = await readJson(req);
    if (!debriefId) return { status: 400, body: { error: 'debriefId_required' } };
    if (!isUuid(debriefId)) return badRequest;
    // Same order as chat: the owner check comes before the coach switch, so a stranger learns nothing.
    const existing = await deps.db.getDebrief(debriefId);
    if (!existing || existing.user_id !== user.id) return notFound;
    const settings = await settingsFor(deps, user.id);
    if (settings.enabled !== true) return coachOff;
    const claimed = await deps.db.claimOne(debriefId, user.id);
    if (!claimed) return { status: 200, body: { debrief: existing } };
    await runOne(claimed, deps);
    // Always the stored row (one shape, and the winner's text if our claim was lost), never the dropped result.
    const stored = await deps.db.getDebrief(debriefId);
    return stored ? { status: 200, body: { debrief: stored } } : notFound;
  }

  if (route === 'chat') {
    if (req.method !== 'GET' && req.method !== 'POST') return notFound;
    const isPost = req.method === 'POST';
    const body = isPost ? await readJson(req) : {};
    const accountId = isPost ? body.accountId : url.searchParams.get('accountId');
    const debriefId = (isPost ? body.debriefId : url.searchParams.get('debriefId')) || null;
    if (!accountId) return { status: 400, body: { error: 'accountId_required' } };
    if (!isUuid(accountId) || (debriefId !== null && !isUuid(debriefId))) return badRequest;
    const account = await deps.db.getAccount(accountId);
    if (!account || account.user_id !== user.id) return notFound;
    let threadDebrief = null;
    if (debriefId) {
      threadDebrief = await deps.db.getDebrief(debriefId);
      if (!threadDebrief || threadDebrief.user_id !== user.id || threadDebrief.account_id !== accountId) return notFound;
    }
    const settings = await settingsFor(deps, user.id);
    if (settings.enabled !== true) return coachOff;

    if (!isPost) {
      return { status: 200, body: { messages: await deps.db.listThread(user.id, accountId, debriefId, THREAD_LIMIT) } };
    }
    const answer = deps.answerChat || defaultAnswerChat;
    return answer(
      { message: body.message, language: settings.language, threadDebrief },
      deps.makeChatDeps(user, accountId, debriefId, settings),
    );
  }

  return notFound;
}
