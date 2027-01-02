// ============================================================
// FinhubKH Journal — coach Edge Function (AI Advisor v2)
// Logic: ../_shared/coach/*.js (unit tested in Vitest). This file wires the platform in.
//   POST /coach/run       pg_cron, x-sync-secret = COACH_SYNC_SECRET: write one queued debrief
//   POST /coach/generate  user JWT, coach on: write one of the user's pending debriefs now
//   POST /coach/analyze   user JWT, coach on: spend one of today's 3 credits and write a daily debrief
//   GET/POST /coach/chat  user JWT: load thread or run streaming/JSON Copilot turn with tool calling
//   GET/PATCH/DELETE /coach/threads  user JWT: multi-thread Copilot history
//   GET  /coach/brief     user JWT: deterministic pre-session game plan
//   GET/POST /coach/playbook user JWT: deterministic playbook + persisted AI executive audit
// ============================================================
// deno-lint-ignore-file no-explicit-any

import { requireUser, serviceClient } from '../_shared/auth.ts';
import { corsHeadersFor, jsonResponse } from '../_shared/cors.ts';
import { addDaysIso, focusCutoff, localToday } from '../_shared/coach/dates.js';
import { createCoachLlm, DEFAULT_COACH_GEMINI_MODELS } from '../_shared/coach/llm.js';
import { COACH_DAILY_MESSAGE_LIMIT } from '../_shared/coach/chat.js';
import { handleCoachRequest } from '../_shared/coach/routes.js';
import { FAST_MODEL, keyRotator, parseApiKeys } from '../_shared/coach/sealion.js';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const EMBED_SECRET = Deno.env.get('EMBED_FUNCTION_SECRET') ?? '';
const GEMINI_API_KEY = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
const COACH_GEMINI_MODEL = (Deno.env.get('COACH_GEMINI_MODEL') ?? '').trim();
const GEMINI_MODELS = COACH_GEMINI_MODEL
  ? [COACH_GEMINI_MODEL, ...DEFAULT_COACH_GEMINI_MODELS]
  : [...DEFAULT_COACH_GEMINI_MODELS];
const nextSealionKey = keyRotator(parseApiKeys(Deno.env.get('SEALION_API_KEYS'), Deno.env.get('SEALION_API_KEY')));
const SEALION_MODEL = Deno.env.get('SEALION_MODEL') || FAST_MODEL;
const MODEL = GEMINI_API_KEY ? GEMINI_MODELS[0] : SEALION_MODEL;
const TRADE_COLUMNS = 'id,date,result,r_value,pnl_usd,lot_size,notes,model,session,symbol,direction,open_time,close_time';
const DEBRIEF_COLUMNS = 'id,user_id,account_id,kind,period_start,period_end,status,grade,content,stats_snapshot,attempts,regenerations,seen_at,error,created_at,updated_at';
const TRADE_PAGE_SIZE = 1000;
const TRADE_MAX_ROWS = 10000;

const db = serviceClient();

function must(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** True when a v2 migration table/column hasn't been deployed yet (42P01 / 42703 / PGRST205). */
function isMissingSchema(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42P01' || code === '42703' || code === 'PGRST205' || code === 'PGRST204'
    || /does not exist|Could not find the (table|column)/i.test(msg);
}

async function loadTrades(userId: string, accountId: string, from: string, to: string): Promise<any[]> {
  const newestFirst: any[] = [];
  for (let offset = 0; offset < TRADE_MAX_ROWS; offset += TRADE_PAGE_SIZE) {
    const page = must(
      await db.from('trades').select(TRADE_COLUMNS).eq('user_id', userId).eq('account_id', accountId)
        .gte('date', from).lte('date', to)
        .order('date', { ascending: false })
        .order('close_time', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .range(offset, offset + TRADE_PAGE_SIZE - 1),
    ) ?? [];
    newestFirst.push(...page);
    if (page.length < TRADE_PAGE_SIZE) break;
  }
  return [...newestFirst].reverse();
}

async function loadHighImpactEvents(from: string, to: string): Promise<any[]> {
  try {
    const startIso = `${addDaysIso(from, -1)}T00:00:00Z`;
    const endIso = `${addDaysIso(to, 1)}T23:59:59Z`;
    const { data, error } = await db
      .from('economic_events')
      .select('currency,title,starts_at,impact,all_day')
      .eq('impact', 'high')
      .eq('all_day', false)
      .gte('starts_at', startIso)
      .lte('starts_at', endIso)
      .limit(400);
    if (error) {
      console.warn('coach: high-impact calendar lookup failed', { message: error.message });
      return [];
    }
    return data ?? [];
  } catch (err) {
    console.warn('coach: high-impact calendar lookup threw', { message: (err as Error)?.message || String(err) });
    return [];
  }
}

async function embed(text: string): Promise<number[] | null> {
  if (!EMBED_SECRET) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-embed-secret': EMBED_SECRET },
      body: JSON.stringify({ mode: 'query', content: text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.warn('coach: note search failed', { stage: 'embed', status: res.status });
      return null;
    }
    const data = await res.json();
    return Array.isArray(data?.embedding) ? data.embedding : null;
  } catch (err) {
    console.warn('coach: note search failed', { stage: 'embed', message: (err as Error)?.message || String(err) });
    return null;
  }
}

async function searchNotes(
  userId: string,
  accountId: string,
  query: string,
  from: string | null = null,
  to: string | null = null,
): Promise<any[]> {
  const embedding = await embed(query);
  if (!embedding) return [];
  const { data, error } = await db.rpc('coach_match_journal_embeddings', {
    p_user_id: userId,
    p_account_id: accountId,
    p_query_embedding: embedding,
    p_from: from,
    p_to: to,
    p_match_count: 6,
  });
  if (error) {
    console.warn('coach: note search failed', { stage: 'rpc', message: error.message });
    return [];
  }
  return data ?? [];
}

const llm = createCoachLlm({
  geminiApiKey: GEMINI_API_KEY,
  geminiModels: GEMINI_MODELS,
  nextSealionKey,
  sealionModel: SEALION_MODEL,
});

async function listThread(
  userId: string,
  accountId: string,
  debriefId: string | null,
  limit: number,
  threadId: string | null = null,
) {
  let q: any = db.from('ai_chat_messages').select('id,role,content,created_at')
    .eq('user_id', userId).eq('account_id', accountId).eq('channel', 'coach');
  if (threadId) {
    q = q.eq('thread_id', threadId);
  } else if (debriefId) {
    q = q.eq('debrief_id', debriefId);
  } else {
    q = q.is('debrief_id', null).is('thread_id', null);
  }
  const res = await q.order('created_at', { ascending: false }).limit(limit);
  // Graceful fallback if thread_id column doesn't exist yet on an older DB
  if (res.error && isMissingSchema(res.error)) {
    let legacy: any = db.from('ai_chat_messages').select('id,role,content,created_at')
      .eq('user_id', userId).eq('account_id', accountId).eq('channel', 'coach');
    legacy = debriefId ? legacy.eq('debrief_id', debriefId) : legacy.is('debrief_id', null);
    const rows = must(await legacy.order('created_at', { ascending: false }).limit(limit)) ?? [];
    return [...rows].reverse();
  }
  const rows = must(res) ?? [];
  return [...rows].reverse();
}

async function latestDebrief(userId: string, accountId: string, kind: 'daily' | 'weekly') {
  return must(
    await db.from('coach_debriefs').select(DEBRIEF_COLUMNS)
      .eq('user_id', userId).eq('account_id', accountId).eq('kind', kind).eq('status', 'ready')
      .order('period_end', { ascending: false }).limit(1).maybeSingle(),
  );
}

async function recentDebriefs(userId: string, accountId: string) {
  const [daily, weekly] = await Promise.all([
    must(
      await db.from('coach_debriefs').select(DEBRIEF_COLUMNS)
        .eq('user_id', userId).eq('account_id', accountId).eq('kind', 'daily').eq('status', 'ready')
        .order('period_end', { ascending: false }).limit(3),
    ) ?? [],
    must(
      await db.from('coach_debriefs').select(DEBRIEF_COLUMNS)
        .eq('user_id', userId).eq('account_id', accountId).eq('kind', 'weekly').eq('status', 'ready')
        .order('period_end', { ascending: false }).limit(2),
    ) ?? [],
  ]);
  return [...daily, ...weekly];
}

const PLAYBOOK_DAILY_LIMIT = 10;

/** Takes one unit of today's quota (coach_daily_usage). Null when the cap is reached. */
async function consumeQuota(userId: string, kind: string, limit: number): Promise<number | null> {
  const used = must(await db.rpc('consume_coach_quota', { p_user_id: userId, p_kind: kind, p_limit: limit }));
  return used == null ? null : Number(used);
}

const deps: any = {
  enabled: Deno.env.get('COACH_ENABLED') === 'true',
  syncSecret: Deno.env.get('COACH_SYNC_SECRET') ?? '',
  getUser: async (req: Request) => {
    try {
      return await requireUser(req);
    } catch (err) {
      if (err instanceof Response) return null;
      throw err;
    }
  },
  db: {
    claimNext: async (limit: number) => must(await db.rpc('claim_coach_debriefs', { p_limit: limit })) ?? [],
    claimOne: async (id: string, userId: string) =>
      (must(await db.rpc('claim_coach_debrief', { p_id: id, p_user_id: userId })) ?? [])[0] ?? null,
    getDebrief: async (id: string) =>
      must(await db.from('coach_debriefs').select(DEBRIEF_COLUMNS).eq('id', id).maybeSingle()),
    saveDebrief: async (row: any, update: Record<string, unknown>): Promise<boolean> => {
      const updated = must(await db.from('coach_debriefs').update(update)
        .eq('id', row.id).eq('status', 'running').eq('claimed_at', row.claimed_at)
        .select('id'));
      const saved = Array.isArray(updated) && updated.length > 0;
      if (!saved) console.warn('coach: lease lost', { debrief: row.id });
      return saved;
    },
    getAccount: async (id: string) =>
      must(await db.from('trading_accounts').select('id,user_id,name').eq('id', id).maybeSingle()),
    getSettings: async (userId: string) =>
      must(await db.from('coach_settings').select('enabled,language,timezone').eq('user_id', userId).maybeSingle()),
    listThread,
    listThreads: async (userId: string, accountId: string) => {
      const { data, error } = await db.from('coach_threads')
        .select('id,account_id,debrief_id,title,created_at,updated_at')
        .eq('user_id', userId).eq('account_id', accountId)
        .order('updated_at', { ascending: false }).limit(30);
      if (error) {
        if (isMissingSchema(error)) return [];
        throw new Error(error.message);
      }
      return data ?? [];
    },
    getThread: async (userId: string, threadId: string) => {
      const { data, error } = await db.from('coach_threads')
        .select('id,user_id,account_id,debrief_id,title,created_at,updated_at')
        .eq('id', threadId).eq('user_id', userId).maybeSingle();
      if (error) {
        if (isMissingSchema(error)) return null;
        throw new Error(error.message);
      }
      return data;
    },
    createThread: async (userId: string, accountId: string, debriefId: string | null, title: string) => {
      const { data, error } = await db.from('coach_threads')
        .insert({ user_id: userId, account_id: accountId, debrief_id: debriefId, title })
        .select('id,account_id,debrief_id,title,created_at,updated_at')
        .single();
      if (error) {
        if (isMissingSchema(error)) return null;
        throw new Error(error.message);
      }
      return data;
    },
    touchThread: async (userId: string, threadId: string) => {
      await db.from('coach_threads')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', threadId).eq('user_id', userId);
    },
    renameThread: async (userId: string, threadId: string, title: string) => {
      const { data, error } = await db.from('coach_threads')
        .update({ title, updated_at: new Date().toISOString() })
        .eq('id', threadId).eq('user_id', userId)
        .select('id,account_id,debrief_id,title,created_at,updated_at')
        .maybeSingle();
      if (error) {
        if (isMissingSchema(error)) return null;
        throw new Error(error.message);
      }
      return data;
    },
    deleteThread: async (userId: string, threadId: string) => {
      const { error } = await db.from('coach_threads').delete().eq('id', threadId).eq('user_id', userId);
      if (error && !isMissingSchema(error)) throw new Error(error.message);
    },
    getPlaybookAudit: async (userId: string, accountId: string, rangeKey: string, language: string) => {
      const { data, error } = await db.from('coach_playbook_audits')
        .select('memo,updated_at,created_at,model')
        .eq('user_id', userId).eq('account_id', accountId).eq('range_key', rangeKey).eq('language', language)
        .maybeSingle();
      if (error) {
        if (isMissingSchema(error)) return null;
        throw new Error(error.message);
      }
      return data;
    },
    savePlaybookAudit: async ({ userId, accountId, rangeKey, language, memo, auditSnapshot, model }: any) => {
      const { data, error } = await db.from('coach_playbook_audits')
        .upsert(
          {
            user_id: userId,
            account_id: accountId,
            range_key: rangeKey,
            language,
            memo,
            audit_snapshot: auditSnapshot,
            model,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'account_id,range_key,language' },
        )
        .select('updated_at')
        .single();
      if (error) {
        if (isMissingSchema(error)) return null;
        throw new Error(error.message);
      }
      return data;
    },
    spendAnalysis: async (userId: string, accountId: string, day: string) =>
      must(await db.rpc('coach_spend_analysis', { p_user_id: userId, p_account_id: accountId, p_day: day })),
    refundCredit: async (creditUseId: string) =>
      must(await db.rpc('coach_refund_credit', { p_credit_use_id: creditUseId })),
  },
  makeGenerateDeps: (row: any, settings: any) => ({
    loadTrades: (from: string, to: string) => loadTrades(row.user_id, row.account_id, from, to),
    loadHighImpactEvents: (from: string, to: string) => loadHighImpactEvents(from, to),
    loadPreviousFocus: async () => {
      const prev = must(
        await db.from('coach_debriefs').select('content')
          .eq('user_id', row.user_id).eq('account_id', row.account_id).eq('kind', row.kind).eq('status', 'ready')
          .lt('period_start', row.period_start)
          .gte('period_end', focusCutoff(row.kind, row.period_start))
          .order('period_start', { ascending: false }).limit(1).maybeSingle(),
      );
      return prev?.content?.focus_next ?? null;
    },
    searchNotes: (query: string) => searchNotes(row.user_id, row.account_id, query, row.period_start, row.period_end),
    llm,
    language: settings.language,
    timeZone: settings.timezone,
    model: MODEL,
  }),
  makeChatDeps: (user: any, accountId: string, debriefId: string | null, settings: any, threadId: string | null = null, account: any = null) => ({
    today: localToday(settings.timezone),
    timeZone: settings.timezone,
    accountName: account?.name || null,
    // Called once per turn, before any model spend. A separate counter survives thread deletion.
    countUserMessagesToday: async () =>
      (await consumeQuota(user.id, 'chat', COACH_DAILY_MESSAGE_LIMIT)) ?? COACH_DAILY_MESSAGE_LIMIT + 1,
    loadThread: (limit: number) => listThread(user.id, accountId, debriefId, limit, threadId),
    loadLatestDebriefs: () => recentDebriefs(user.id, accountId),
    loadTrades: (from: string, to: string) => loadTrades(user.id, accountId, from, to),
    loadHighImpactEvents: (from: string, to: string) => loadHighImpactEvents(from, to),
    loadSymbols: async () => {
      const rows = must(
        await db.from('trades').select('symbol').eq('user_id', user.id).eq('account_id', accountId)
          .not('symbol', 'is', null).order('date', { ascending: false }).limit(1000),
      ) ?? [];
      return [...new Set(rows.map((r: any) => r.symbol))];
    },
    searchNotes: (query: string) => searchNotes(user.id, accountId, query),
    saveUserMessage: async (content: string) => {
      const payload: Record<string, unknown> = {
        user_id: user.id,
        account_id: accountId,
        channel: 'coach',
        debrief_id: debriefId,
        role: 'user',
        content,
      };
      if (threadId) payload.thread_id = threadId;
      let res = await db.from('ai_chat_messages').insert(payload).select('id').single();
      if (res.error && threadId && isMissingSchema(res.error)) {
        delete payload.thread_id;
        res = await db.from('ai_chat_messages').insert(payload).select('id').single();
      }
      return must(res).id;
    },
    deleteMessage: async (id: string) => {
      must(await db.from('ai_chat_messages').delete().eq('id', id).eq('user_id', user.id));
    },
    saveAssistantMessage: async (content: string) => {
      const payload: Record<string, unknown> = {
        user_id: user.id,
        account_id: accountId,
        channel: 'coach',
        debrief_id: debriefId,
        role: 'assistant',
        content,
      };
      if (threadId) payload.thread_id = threadId;
      const res = await db.from('ai_chat_messages').insert(payload);
      if (res.error && threadId && isMissingSchema(res.error)) {
        delete payload.thread_id;
        must(await db.from('ai_chat_messages').insert(payload));
        return;
      }
      must(res);
    },
    llm,
  }),
  makeBriefDeps: (user: any, accountId: string, settings: any) => ({
    today: localToday(settings.timezone),
    loadTrades: (from: string, to: string) => loadTrades(user.id, accountId, from, to),
    loadHighImpactEvents: (from: string, to: string) => loadHighImpactEvents(from, to),
    loadLatestDebrief: async () => (await latestDebrief(user.id, accountId, 'daily')) || (await latestDebrief(user.id, accountId, 'weekly')),
  }),
  makePlaybookDeps: (user: any, accountId: string, settings: any) => ({
    consumeQuota: async () => (await consumeQuota(user.id, 'playbook', PLAYBOOK_DAILY_LIMIT)) != null,
    today: localToday(settings.timezone),
    loadTrades: (from: string, to: string) => loadTrades(user.id, accountId, from, to),
    loadHighImpactEvents: (from: string, to: string) => loadHighImpactEvents(from, to),
    llm,
  }),
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  try {
    const result: any = await handleCoachRequest(req, deps);
    if (result?.stream) {
      return new Response(result.stream, {
        status: result.status || 200,
        headers: { ...corsHeadersFor(req), ...(result.headers || {}) },
      });
    }
    return jsonResponse(result.body, result.status, req);
  } catch (err) {
    console.error('coach: unhandled error', err);
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }
});
