// ============================================================
// FinhubKH Journal — economic-calendar-predict Edge Function
// Daily (pg_cron + pg_net): AI-predict pending economic_events (not predicted, no actual, a
// forecast, starting after now, this week or later: calendarPredict.js pendingCriteria) and save
// them via public.save_economic_predictions. A prediction is cleared again by
// replace_economic_week when the event's forecast changes, so the next run predicts it anew.
// Enrichment backfill is intentional: rows that already have a core prediction but lack rich
// fields (prediction_about, etc.) are loaded after fresh unpredicted rows; Gemini may run again
// for them. save_economic_predictions does not overwrite core prediction fields when predicted_at
// is already set.
// Called by the cron job only, with the x-sync-secret header (MARKETS_SYNC_SECRET).
// Requires GEMINI_API_KEY; optional GEMINI_MODEL / GEMINI_FALLBACK_MODEL override the models.
// ============================================================

import { serviceClient } from '../_shared/auth.ts';
import { jsonResponse } from '../_shared/cors.ts';
import { runCalendarPredict } from '../_shared/markets/calendarPredict.js';
import { postJson, statusRecorder } from '../_shared/markets/edge.ts';
import { requestGeminiPredictions, resolveGeminiModels } from '../_shared/markets/gemini.js';
import { secretMatches } from '../_shared/markets/secret.js';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
  if (!secretMatches(req.headers.get('x-sync-secret'), Deno.env.get('MARKETS_SYNC_SECRET'))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const apiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  const { model, fallbackModel } = resolveGeminiModels((name: string) => Deno.env.get(name));
  const db = serviceClient();

  const result = await runCalendarPredict({
    apiKey,
    model,
    fallbackModel,
    // Fresh unpredicted + enrichment backlog; runCalendarPredict keeps isPendingPrediction or isPendingEnrichment.
    loadPendingEvents: async ({ minWeekStart, startsAfter, impacts, limit }: {
      minWeekStart: string;
      startsAfter: string;
      impacts: string[];
      limit: number;
    }) => {
      const base = () => db
        .from('economic_events')
        .select('id,currency,title,starts_at,impact,forecast,previous,actual,predicted_at,prediction_about,week_start')
        .in('impact', impacts)
        .order('starts_at', { ascending: true })
        .order('id', { ascending: true });

      const { data: fresh, error: e1 } = await base()
        .is('predicted_at', null)
        .is('actual', null)
        .not('forecast', 'is', null)
        .gt('starts_at', startsAfter)
        .gte('week_start', minWeekStart)
        .limit(limit);
      if (e1) throw new Error(e1.message);

      const remaining = Math.max(0, limit - (fresh?.length ?? 0));
      let enrich: typeof fresh = [];
      if (remaining > 0) {
        // Full backfill: any predicted row still missing analysis (including past weeks).
        const { data, error: e2 } = await base()
          .not('predicted_at', 'is', null)
          .is('prediction_about', null)
          .not('forecast', 'is', null)
          .limit(remaining);
        if (e2) throw new Error(e2.message);
        enrich = data ?? [];
      }

      const seen = new Set<string>();
      const out = [];
      for (const row of [...(fresh ?? []), ...enrich]) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        out.push(row);
      }
      return out;
    },
    loadHistory: async ({ currencies, titles }: { currencies: string[]; titles: string[] }) => {
      if (!currencies.length || !titles.length) return [];
      const { data, error } = await db
        .from('economic_events')
        .select('currency,title,starts_at,actual')
        .in('currency', currencies)
        .in('title', titles)
        .not('actual', 'is', null)
        .order('starts_at', { ascending: false })
        .limit(500);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    loadMacro: async ({ currencies }: { currencies: string[] }) => {
      if (!currencies.length) return [];
      const { data, error } = await db
        .from('macro_indicators')
        .select('currency,indicator,period,value')
        .in('currency', currencies)
        .order('period', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    // 40 s per model call: a batch started just before the 100 s deadline (no fallback after
    // it) still ends inside the 150 s Edge Function limit.
    generateBatch: (args) =>
      requestGeminiPredictions({
        ...args,
        postJson: (url: string, payload: unknown, headers: Record<string, string>) =>
          postJson(url, payload, headers, 40_000),
      }),
    savePredictions: async (predictions: unknown[]) => {
      const { data, error } = await db.rpc('save_economic_predictions', { p_predictions: predictions });
      if (error) throw new Error(error.message);
      return data;
    },
    recordStatus: statusRecorder(db, 'economic-calendar-predict'),
  });

  return jsonResponse(result);
});
