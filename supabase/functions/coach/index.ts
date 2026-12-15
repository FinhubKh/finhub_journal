// ============================================================
// FinhubKH Journal — coach Edge Function (AI Coach)
// Logic: ../_shared/coach/*.js (unit tested in Vitest). This file wires the platform in.
//   POST /coach/run       pg_cron, x-sync-secret = COACH_SYNC_SECRET: write one queued debrief
//   POST /coach/generate  user JWT, coach on: write one of the user's pending debriefs now, answer with the stored row
//   POST /coach/analyze   user JWT, coach on: spend one of today's 3 credits and write a picked day's daily debrief now
//   POST /coach/chat      user JWT: one coach chat turn
//   GET  /coach/chat      user JWT: a chat thread (?accountId=&debriefId=)
// Secrets: COACH_ENABLED ('true' to run), COACH_SYNC_SECRET, SEALION_API_KEYS (comma-separated, used in turn)
// and/or SEALION_API_KEY, optional
// SEALION_MODEL, EMBED_FUNCTION_SECRET (journal note search; without it, notes are skipped).
// ============================================================
// deno-lint-ignore-file no-explicit-any

import { requireUser, serviceClient } from '../_shared/auth.ts';
import { corsHeadersFor, jsonResponse } from '../_shared/cors.ts';
import { addDaysIso, focusCutoff, localToday } from '../_shared/coach/dates.js';
import { createCoachLlm, DEFAULT_COACH_GEMINI_MODELS } from '../_shared/coach/llm.js';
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

/**
 * The trader's trades in [from, to], oldest first, paginated in 1,000-row chunks (up to 10,000 rows)
 * so active multi-order accounts never silently truncate at PostgREST's 1,000-row cap.
 */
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
  if (!EMBED_SECRET) return null; // not set up: notes are skipped on purpose, not a failure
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

/**
 * Journal note search, optionally limited to note dates in [from, to]; [] on any failure (the coach still
 * works from stats and trades), with a warning so a broken search shows up in the logs.
 */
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

async function listThread(userId: string, accountId: string, debriefId: string | null, limit: number) {
  let q: any = db.from('ai_chat_messages').select('id,role,content,created_at')
    .eq('user_id', userId).eq('account_id', accountId).eq('channel', 'coach');
  q = debriefId ? q.eq('debrief_id', debriefId) : q.is('debrief_id', null);
  const rows = must(await q.order('created_at', { ascending: false }).limit(limit)) ?? [];
  return [...rows].reverse();
}

/** The newest ready debrief of one kind for an account, or null. */
async function latestDebrief(userId: string, accountId: string, kind: 'daily' | 'weekly') {
  return must(
    await db.from('coach_debriefs').select(DEBRIEF_COLUMNS)
      .eq('user_id', userId).eq('account_id', accountId).eq('kind', kind).eq('status', 'ready')
      .order('period_end', { ascending: false }).limit(1).maybeSingle(),
  );
}

const deps: any = {
  enabled: Deno.env.get('COACH_ENABLED') === 'true',
  syncSecret: Deno.env.get('COACH_SYNC_SECRET') ?? '',
  // requireUser throws a 401 Response on purpose; that is "not signed in". Anything else is a real
  // failure and is rethrown (a 500), so the web app does not sign the user out over an outage.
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
    // Lease guard: a worker whose row was reclaimed must not overwrite the newer result.
    // Resolves to whether a row was updated; false means the lease was lost and the result dropped.
    saveDebrief: async (row: any, update: Record<string, unknown>): Promise<boolean> => {
      const updated = must(await db.from('coach_debriefs').update(update)
        .eq('id', row.id).eq('status', 'running').eq('claimed_at', row.claimed_at)
        .select('id'));
      const saved = Array.isArray(updated) && updated.length > 0;
      if (!saved) console.warn('coach: lease lost', { debrief: row.id });
      return saved;
    },
    getAccount: async (id: string) =>
      must(await db.from('trading_accounts').select('id,user_id').eq('id', id).maybeSingle()),
    getSettings: async (userId: string) =>
      must(await db.from('coach_settings').select('enabled,language,timezone').eq('user_id', userId).maybeSingle()),
    listThread,
    // jsonb from coach_spend_analysis: { outcome, left?, debrief?, credit_use_id? } (see the 2026-12-12 migration).
    spendAnalysis: async (userId: string, accountId: string, day: string) =>
      must(await db.rpc('coach_spend_analysis', { p_user_id: userId, p_account_id: accountId, p_day: day })),
    refundCredit: async (creditUseId: string) =>
      must(await db.rpc('coach_refund_credit', { p_credit_use_id: creditUseId })),
  },
  makeGenerateDeps: (row: any, settings: any) => ({
    loadTrades: (from: string, to: string) => loadTrades(row.user_id, row.account_id, from, to),
    loadHighImpactEvents: (from: string, to: string) => loadHighImpactEvents(from, to),
    // Only a recent debrief's focus counts: its period must have ended within 7 days (daily) or 14 (weekly) of this one's start.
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
  makeChatDeps: (user: any, accountId: string, debriefId: string | null, settings: any) => ({
    today: localToday(settings.timezone),
    timeZone: settings.timezone,
    // The daily limit counts per UTC day (spec), whatever the user's own time zone is.
    countUserMessagesToday: async () => {
      const since = new Date();
      since.setUTCHours(0, 0, 0, 0);
      const { count, error } = await db.from('ai_chat_messages')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).eq('channel', 'coach').eq('role', 'user')
        .gte('created_at', since.toISOString());
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    loadThread: (limit: number) => listThread(user.id, accountId, debriefId, limit),
    loadLatestDebriefs: async () => {
      const [daily, weekly] = await Promise.all([
        latestDebrief(user.id, accountId, 'daily'),
        latestDebrief(user.id, accountId, 'weekly'),
      ]);
      return [daily, weekly].filter(Boolean);
    },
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
    // The user message is saved before counting (so parallel sends can't beat the daily limit),
    // the reply after the model answers; separate inserts keep created_at in order.
    saveUserMessage: async (content: string) => {
      const row = must(await db.from('ai_chat_messages').insert({
        user_id: user.id, account_id: accountId, channel: 'coach', debrief_id: debriefId, role: 'user', content,
      }).select('id').single());
      return row.id;
    },
    deleteMessage: async (id: string) => {
      must(await db.from('ai_chat_messages').delete().eq('id', id).eq('user_id', user.id));
    },
    saveAssistantMessage: async (content: string) => {
      must(await db.from('ai_chat_messages').insert({
        user_id: user.id, account_id: accountId, channel: 'coach', debrief_id: debriefId, role: 'assistant', content,
      }));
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
    today: localToday(settings.timezone),
    loadTrades: (from: string, to: string) => loadTrades(user.id, accountId, from, to),
    loadHighImpactEvents: (from: string, to: string) => loadHighImpactEvents(from, to),
    llm,
  }),
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  try {
    const { status, body } = await handleCoachRequest(req, deps);
    return jsonResponse(body, status, req);
  } catch (err) {
    console.error('coach: unhandled error', err);
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }
});
