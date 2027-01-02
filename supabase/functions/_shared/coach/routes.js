/**
 * Coach Edge Function routes (AI Advisor v2):
 * - POST /coach/run          cron worker
 * - POST /coach/generate     generate pending debrief now
 * - POST /coach/analyze      spend 1 credit to analyze a day
 * - GET/POST /coach/chat     thread history + JSON or SSE streaming Copilot chat
 * - GET/PATCH/DELETE /coach/threads  multi-thread Copilot history management
 * - GET /coach/brief         deterministic pre-session game plan
 * - GET/POST /coach/playbook deterministic playbook + persisted AI executive audit
 */
import { secretMatches } from '../markets/secret.js';
import { answerChat as defaultAnswerChat, deriveThreadTitle, streamChat as defaultStreamChat } from './chat.js';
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value) => typeof value === 'string' && DAY_RE.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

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

async function runOne(row, deps, { manual = false } = {}) {
  const settings = await settingsFor(deps, row.user_id);
  const update = await generateDebrief(row, deps.makeGenerateDeps(row, settings), deps.now ? deps.now() : new Date());
  if (manual && Object.hasOwn(update, 'regenerations')) update.regenerations = row.regenerations ?? 0;
  const saved = (await deps.db.saveDebrief(row, update)) === true;
  return { update, saved };
}

async function refundQuietly(deps, creditUseId) {
  try {
    return (await deps.db.refundCredit(creditUseId)) === true;
  } catch (err) {
    console.warn('coach: refund failed', { creditUseId, message: err?.message });
    return false;
  }
}

function encodeSse(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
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
    const existing = await deps.db.getDebrief(debriefId);
    if (!existing || existing.user_id !== user.id) return notFound;
    const settings = await settingsFor(deps, user.id);
    if (settings.enabled !== true) return coachOff;
    const claimed = await deps.db.claimOne(debriefId, user.id);
    if (!claimed) return { status: 200, body: { debrief: existing } };
    await runOne(claimed, deps);
    const stored = await deps.db.getDebrief(debriefId);
    return stored ? { status: 200, body: { debrief: stored } } : notFound;
  }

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
      wrote = saved && update.status === 'ready' && !update.error;
    } finally {
      if (!wrote) refunded = await refundQuietly(deps, spent.credit_use_id);
    }
    const stored = await deps.db.getDebrief(spent.debrief.id);
    if (!stored) return notFound;
    return {
      status: 200,
      body: { debrief: stored, credits: { left: refunded ? spent.left + 1 : spent.left, refunded } },
    };
  }

  // Multi-thread Copilot history: GET list, PATCH rename, DELETE remove.
  if (route === 'threads') {
    if (req.method === 'GET') {
      const accountId = url.searchParams.get('accountId');
      if (!accountId) return { status: 400, body: { error: 'accountId_required' } };
      if (!isUuid(accountId)) return badRequest;
      const account = await deps.db.getAccount(accountId);
      if (!account || account.user_id !== user.id) return notFound;
      const threads = typeof deps.db.listThreads === 'function'
        ? await deps.db.listThreads(user.id, accountId)
        : [];
      return { status: 200, body: { threads } };
    }
    if (req.method === 'DELETE') {
      const threadId = url.searchParams.get('threadId');
      if (!threadId || !isUuid(threadId)) return badRequest;
      if (typeof deps.db.deleteThread === 'function') {
        await deps.db.deleteThread(user.id, threadId);
      }
      return { status: 200, body: { ok: true } };
    }
    if (req.method === 'PATCH') {
      const { threadId, title } = await readJson(req);
      if (!threadId || !isUuid(threadId) || typeof title !== 'string' || !title.trim()) return badRequest;
      const clean = title.trim().slice(0, 80);
      const thread = typeof deps.db.renameThread === 'function'
        ? await deps.db.renameThread(user.id, threadId, clean)
        : null;
      return thread ? { status: 200, body: { thread } } : notFound;
    }
    return notFound;
  }

  if (route === 'chat') {
    if (req.method !== 'GET' && req.method !== 'POST') return notFound;
    const isPost = req.method === 'POST';
    const body = isPost ? await readJson(req) : {};
    const accountId = isPost ? body.accountId : url.searchParams.get('accountId');
    const debriefId = (isPost ? body.debriefId : url.searchParams.get('debriefId')) || null;
    let threadId = (isPost ? body.threadId : url.searchParams.get('threadId')) || null;
    const createThread = Boolean(isPost && body.newThread);

    if (!accountId) return { status: 400, body: { error: 'accountId_required' } };
    if (!isUuid(accountId) || (debriefId !== null && !isUuid(debriefId)) || (threadId !== null && !isUuid(threadId))) {
      return badRequest;
    }
    const account = await deps.db.getAccount(accountId);
    if (!account || account.user_id !== user.id) return notFound;

    let threadDebrief = null;
    if (debriefId) {
      threadDebrief = await deps.db.getDebrief(debriefId);
      if (!threadDebrief || threadDebrief.user_id !== user.id || threadDebrief.account_id !== accountId) return notFound;
    }

    if (threadId && typeof deps.db.getThread === 'function') {
      const existingThread = await deps.db.getThread(user.id, threadId);
      if (!existingThread || existingThread.account_id !== accountId) return notFound;
    }

    const settings = await settingsFor(deps, user.id);
    if (settings.enabled !== true) return coachOff;

    if (!isPost) {
      const messages = threadId
        ? await deps.db.listThread(user.id, accountId, debriefId, THREAD_LIMIT, threadId)
        : await deps.db.listThread(user.id, accountId, debriefId, THREAD_LIMIT);
      return { status: 200, body: { messages, ...(threadId ? { threadId } : {}) } };
    }

    // Create a named thread automatically when `newThread: true` is passed by Copilot v2.
    let createdThread = null;
    if (!threadId && createThread && typeof deps.db.createThread === 'function') {
      const title = deriveThreadTitle(body.message);
      createdThread = await deps.db.createThread(user.id, accountId, debriefId, title);
      if (createdThread?.id) threadId = createdThread.id;
    } else if (threadId && typeof deps.db.touchThread === 'function') {
      deps.db.touchThread(user.id, threadId).catch(() => {});
    }

    const wantsStream = Boolean(body.stream) || (req.headers.get('accept') || '').includes('text/event-stream');
    const chatDeps = threadId || account.name
      ? deps.makeChatDeps(user, accountId, debriefId, settings, threadId, account)
      : deps.makeChatDeps(user, accountId, debriefId, settings);

    if (wantsStream) {
      const encoder = new TextEncoder();
      const runStream = deps.streamChat || defaultStreamChat;
      const stream = new ReadableStream({
        async start(controller) {
          const emit = (event, payload) => {
            try {
              controller.enqueue(encoder.encode(encodeSse(event, payload)));
            } catch {
              // stream already closed by client
            }
          };
          if (createdThread) {
            emit('thread', { thread: createdThread });
          } else if (threadId) {
            emit('thread', { thread: { id: threadId } });
          }
          try {
            const res = await runStream(
              { message: body.message, language: settings.language, threadDebrief, accountName: account.name || null, onEvent: emit },
              chatDeps,
            );
            if (res.status === 200) {
              emit('done', {
                reply: res.body.reply,
                threadId: threadId || null,
                threadTitle: createdThread?.title || null,
                toolsUsed: res.body.toolsUsed || [],
                referencedTrades: res.body.referencedTrades || [],
              });
            } else {
              emit('error', { status: res.status, code: res.body?.error || 'internal_error' });
            }
          } catch (err) {
            console.error('coach stream error:', err);
            emit('error', { status: 500, code: 'internal_error' });
          } finally {
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        },
      });
      return {
        status: 200,
        stream,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      };
    }

    const answer = deps.answerChat || defaultAnswerChat;
    const answerArgs = { message: body.message, language: settings.language, threadDebrief };
    if (account.name) answerArgs.accountName = account.name;
    const res = await answer(answerArgs, chatDeps);
    if (res.status === 200 && threadId) {
      return {
        status: 200,
        body: {
          ...res.body,
          threadId,
          ...(createdThread?.title ? { threadTitle: createdThread.title } : {}),
        },
      };
    }
    return res;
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

  // Playbook & Multi-Period Audit: GET = deterministic audit + persisted savedMemo; POST = generate & persist.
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
    const [trades, events, savedRow] = await Promise.all([
      pdeps.loadTrades(range.from, range.to),
      pdeps.loadHighImpactEvents(range.from, range.to),
      !isPost && typeof deps.db.getPlaybookAudit === 'function'
        ? deps.db.getPlaybookAudit(user.id, accountId, range.key, settings.language).catch(() => null)
        : Promise.resolve(null),
    ]);
    const audit = buildPlaybookAudit(trades, events, range);
    if (!isPost) {
      return {
        status: 200,
        body: {
          audit,
          ...(savedRow?.memo ? { savedMemo: savedRow.memo, savedAt: savedRow.updated_at || savedRow.created_at || null } : {}),
        },
      };
    }

    if (!trades.length) return { status: 400, body: { error: 'no_trades' } };
    if (typeof pdeps.consumeQuota === 'function' && !(await pdeps.consumeQuota())) {
      return { status: 429, body: { error: 'coach_daily_limit' } };
    }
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

    let savedAt = null;
    if (typeof deps.db.savePlaybookAudit === 'function') {
      const saved = await deps.db.savePlaybookAudit({
        userId: user.id,
        accountId,
        rangeKey: range.key,
        language: settings.language,
        memo: check.value,
        auditSnapshot: audit.overview,
        model: reply.model || null,
      }).catch((err) => {
        console.warn('coach: could not persist playbook audit', { message: err?.message });
        return null;
      });
      savedAt = saved?.updated_at || new Date().toISOString();
    }
    return { status: 200, body: { audit, memo: check.value, ...(savedAt ? { savedAt } : {}) } };
  }

  return notFound;
}
