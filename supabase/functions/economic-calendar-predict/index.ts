// ============================================================
// FinhubKH Journal — economic-calendar-predict Edge Function
// Daily (pg_cron + pg_net): predict upcoming unpredicted economic_events using Gemini and
// save the predictions into public.economic_events via public.save_economic_predictions.
// Events that already have predicted_at set are skipped so Gemini is never called twice for
// the same event.
// Called by the cron job only, with the x-sync-secret header (MARKETS_SYNC_SECRET).
// Requires GEMINI_API_KEY; optional GEMINI_MODEL overrides DEFAULT_GEMINI_MODEL.
// ============================================================

import { serviceClient } from '../_shared/auth.ts';
import { jsonResponse } from '../_shared/cors.ts';
import { runCalendarPredict } from '../_shared/markets/calendarPredict.js';
import { postJson, statusRecorder } from '../_shared/markets/edge.ts';
import { DEFAULT_GEMINI_MODEL, requestGeminiPredictions } from '../_shared/markets/gemini.js';
import { secretMatches } from '../_shared/markets/secret.js';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
  if (!secretMatches(req.headers.get('x-sync-secret'), Deno.env.get('MARKETS_SYNC_SECRET'))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const apiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  const model = (Deno.env.get('GEMINI_MODEL') ?? '').trim() || DEFAULT_GEMINI_MODEL;
  const db = serviceClient();

  const result = await runCalendarPredict({
    apiKey,
    model,
    loadPendingEvents: async ({ minWeekStart, limit }: { minWeekStart: string; limit: number }) => {
      const { data, error } = await db
        .from('economic_events')
        .select('id,currency,title,starts_at,impact,forecast,previous')
        .is('predicted_at', null)
        .is('actual', null)
        .in('impact', ['high', 'medium', 'low'])
        .gte('week_start', minWeekStart)
        .order('starts_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(limit);
      if (error) throw new Error(error.message);
      return data ?? [];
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
    generateBatch: ({ apiKey: key, model: m, events, historyByKey, macroByCurrency }) =>
      requestGeminiPredictions({
        apiKey: key,
        model: m,
        events,
        historyByKey,
        macroByCurrency,
        postJson: (url, payload, headers) => postJson(url, payload, headers, 45_000),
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
