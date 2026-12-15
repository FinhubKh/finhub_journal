/**
 * Coach Edge Function routes (spec: "Edge Function `coach`"). Platform pieces (database,
 * user lookup, SEA-LION) are injected so this file runs under Vitest as well as Deno.
 */
import { secretMatches } from '../markets/secret.js';
import { answerChat as defaultAnswerChat } from './chat.js';
import { addDaysIso } from './dates.js';
import { generateDebrief } from './debrief.js';
import { symbolWords } from './factcheck.js';
import { PLAYBOOK_MEMO_SCHEMA } from './llm.js';
import { buildPlaybookAudit, buildPreSessionBrief, resolveAuditRange } from './playbook.js';
import { buildPlaybookPrompt, tokenBudget } from './prompts.js';
import { parseJsonReply, validatePlaybookMemo } from './validate.js';

export const THREAD_LIMIT = 50;
const DEFAULT_SETTINGS = { language: 'en', timezone: 'Asia/Phnom_Penh' };

const notFound = { status: 404, body: { error: 'not_found' } };
const unauthorized = { status: 401, body: { error: 'Unauthorized' } };
const badRequest = { status: 400, body: { error: 'bad_request' } };
const coachOff = { status: 403, body: { error: 'coach_off' } };

// Ids end up in database filters, so anything that is not a plain UUID is refused up front.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);

// A real calendar date as YYYY-MM-DD (2026-02-30 is refused: Date would roll it over to March).
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value) => typeof value === 'string' && DAY_RE.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

// coach_spend_analysis outcomes other than ok. Only ok spends a credit.
const SPEND_REFUSALS = {
  not_found: notFound,
  coach_off: coachOff,
  bad_day: { status: 400, body: { error: 'bad_day' } },
  no_credits: { status: 429, body: { error: 'no_credits' } },
  busy: { status: 409, body: { error: 'busy' } },
};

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
 * so callers must not present `update` as what is stored. `manual` marks a trader-triggered analysis.
 */
async function runOne(row, deps, { manual = false } = {}) {
  const settings = await settingsFor(deps, row.user_id);
  const update = await generateDebrief(row, deps.makeGenerateDeps(row, settings), deps.now ? deps.now() : new Date());
  // A manual analysis must not use up the automatic rewrite cap (the stale sweep only rewrites rows with fewer
  // than 2 regenerations), so whatever generateDebrief added to the count is taken back.
  if (manual && Object.hasOwn(update, 'regenerations')) update.regenerations = row.regenerations ?? 0;
  // Takes the row so the database layer can check the claim is still ours; resolves to true only if a row was updated.
  const saved = (await deps.db.saveDebrief(row, update)) === true;
  return { update, saved };
}

/** Gives a credit back and says whether it did. Never throws: a failed refund must not hide the write's own outcome or error. */
async function refundQuietly(deps, creditUseId) {
  try {
    return (await deps.db.refundCredit(creditUseId)) === true;
  } catch (err) {
    console.warn('coach: refund failed', { creditUseId, message: err?.message });
    return false;
  }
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

  // Analyze a day: spend one credit and write that day's daily debrief now. The credit comes back
  // unless this request saved a ready debrief; a failed write still retries later, free, via the cron.
  if (route === 'analyze' && req.method === 'POST') {
    const { accountId, day } = await readJson(req);
    if (!isUuid(accountId) || !isDay(day)) return badRequest;
    const spent = await deps.db.spendAnalysis(user.id, accountId, day);
    const refusal = Object.hasOwn(SPEND_REFUSALS, spent?.outcome) ? SPEND_REFUSALS[spent.outcome] : null;
    if (refusal) {
      const body = typeof spent.left === 'number' ? { ...refusal.body, credits: { left: spent.left } } : refusal.body;
      return { status: refusal.status, body };
    }
    if (spent?.outcome !== 'ok') throw new Error(`coach: unexpected spend outcome ${spent?.outcome}`);
    let wrote = false;
    let refunded = false;
    try {
      const { update, saved } = await runOne(spent.debrief, deps, { manual: true });
      // A rewrite that keeps failing ends 'ready' with its old text and an error: that is not a new debrief.
      wrote = saved && update.status === 'ready' && !update.error;
    } finally {
      // Also runs when the write threw; refundQuietly never throws, so the write's own error is the one that propagates.
      if (!wrote) refunded = await refundQuietly(deps, spent.credit_use_id);
    }
    const stored = await deps.db.getDebrief(spent.debrief.id);
    if (!stored) return notFound;
    return {
      status: 200,
      body: { debrief: stored, credits: { left: refunded ? spent.left + 1 : spent.left, refunded } },
    };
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

  // Pre-Session Game Plan: fast deterministic weekday edge + today's high-impact news blackouts + focus rule.
  if (route === 'brief' && req.method === 'GET') {
    const accountId = url.searchParams.get('accountId');
    if (!accountId) return { status: 400, body: { error: 'accountId_required' } };
    if (!isUuid(accountId)) return badRequest;
    const account = await deps.db.getAccount(accountId);
    if (!account || account.user_id !== user.id) return notFound;
    const settings = await settingsFor(deps, user.id);
    if (settings.enabled !== true) return coachOff;
    if (typeof deps.makeBriefDeps !== 'function') return notFound;
    const bdeps = deps.makeBriefDeps(user, accountId, settings);
    const from90d = addDaysIso(bdeps.today, -89);
    const [trades, events, latestDebrief] = await Promise.all([
      bdeps.loadTrades(from90d, bdeps.today),
      bdeps.loadHighImpactEvents(bdeps.today, bdeps.today),
      bdeps.loadLatestDebrief(),
    ]);
    const brief = buildPreSessionBrief({
      trades,
      economicEvents: events,
      latestDebrief,
      todayIso: bdeps.today,
      timeZone: settings.timezone,
    });
    return { status: 200, body: { brief } };
  }

  // Playbook & Multi-Period Audit: GET = instant deterministic audit; POST = audit + AI Executive Memo.
  if (route === 'playbook' && (req.method === 'GET' || req.method === 'POST')) {
    const isPost = req.method === 'POST';
    const body = isPost ? await readJson(req) : {};
    const accountId = isPost ? body.accountId : url.searchParams.get('accountId');
    const rangeParam = (isPost ? body.range : url.searchParams.get('range')) || '90d';
    if (!accountId) return { status: 400, body: { error: 'accountId_required' } };
    if (!isUuid(accountId)) return badRequest;
    const account = await deps.db.getAccount(accountId);
    if (!account || account.user_id !== user.id) return notFound;
    const settings = await settingsFor(deps, user.id);
    if (settings.enabled !== true) return coachOff;
    if (typeof deps.makePlaybookDeps !== 'function') return notFound;

    const pdeps = deps.makePlaybookDeps(user, accountId, settings);
    const range = resolveAuditRange(rangeParam, pdeps.today);
    const [trades, events] = await Promise.all([
      pdeps.loadTrades(range.from, range.to),
      pdeps.loadHighImpactEvents(range.from, range.to),
    ]);
    const audit = buildPlaybookAudit(trades, events, range);
    if (!isPost) return { status: 200, body: { audit } };

    if (!trades.length) return { status: 400, body: { error: 'no_trades' } };
    const prompt = buildPlaybookPrompt({ audit, language: settings.language });
    const memoMaxTokens = tokenBudget(1000, settings.language);
    const memoSymbols = [...(audit.by_symbol || []).map((s) => s.name), ...symbolWords(prompt.user)];
    const callMemo = (userText) => pdeps.llm({
      system: prompt.system,
      user: userText,
      temperature: 0.15,
      maxTokens: memoMaxTokens,
      responseSchema: PLAYBOOK_MEMO_SCHEMA,
    });
    let reply = await callMemo(prompt.user);
    if (reply.status !== 200) return { status: 503, body: { error: 'coach_offline' } };
    let check = validatePlaybookMemo(parseJsonReply(reply.content), { symbols: memoSymbols });
    if (!check.ok) {
      reply = await callMemo(`${prompt.user}\n\nYour previous reply was rejected:\n- ${check.errors.join('\n- ')}\nReturn the corrected JSON only.`);
      if (reply.status !== 200) return { status: 503, body: { error: 'coach_offline' } };
      check = validatePlaybookMemo(parseJsonReply(reply.content), { symbols: memoSymbols });
      if (!check.ok) return { status: 503, body: { error: 'coach_offline' } };
    }
    return { status: 200, body: { audit, memo: check.value } };
  }

  return notFound;
}
