// ============================================================
// FinhubKH Journal — economic-calendar-predict Edge Function
// Daily (pg_cron + pg_net) plus optional near-release refreshes: AI-predict pending
// economic_events and save via public.save_economic_predictions. High-impact rows that
// start within ~6h and were first predicted early are cleared and re-run. Forecast changes
// still clear predictions in replace_economic_week. Enrichment backfills rich fields only.
// Called with x-sync-secret (MARKETS_SYNC_SECRET).
// Requires GEMINI_API_KEY; optional GEMINI_MODEL / GEMINI_FALLBACK_MODEL /
// GEMINI_HIGH_IMPACT_MODEL.
// ============================================================

import { serviceClient } from '../_shared/auth.ts';
import { jsonResponse } from '../_shared/cors.ts';
import { HISTORY_PER_EVENT, runCalendarPredict } from '../_shared/markets/calendarPredict.js';
import { postJson, statusRecorder } from '../_shared/markets/edge.ts';
import { requestGeminiPredictions, resolveGeminiModels } from '../_shared/markets/gemini.js';
import { secretMatches } from '../_shared/markets/secret.js';

const PREDICTION_CLEAR = {
  prediction: null,
  prediction_bias: null,
  prediction_confidence: null,
  prediction_rationale: null,
  prediction_about: null,
  prediction_impact: null,
  prediction_why: null,
  prediction_sources: null,
  prediction_model: null,
  prediction_forecast: null,
  predicted_at: null,
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, req);
  if (!secretMatches(req.headers.get('x-sync-secret'), Deno.env.get('MARKETS_SYNC_SECRET'))) {
    return jsonResponse({ error: 'Unauthorized' }, 401, req);
  }

  const apiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  const { model, fallbackModel, highImpactModel } = resolveGeminiModels((name: string) => Deno.env.get(name));
  const db = serviceClient();

  const result = await runCalendarPredict({
    apiKey,
    model,
    fallbackModel,
    highImpactModel,
    loadPendingEvents: async ({ minWeekStart, startsAfter, impacts, limit, refreshUntil }: {
      minWeekStart: string;
      startsAfter: string;
      impacts: string[];
      limit: number;
      refreshUntil?: string;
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

      const seen = new Set<string>();
      const out = [];
      for (const row of fresh ?? []) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        out.push(row);
      }

      // Near-release high-impact refresh candidates (cleared later if isPendingRefresh).
      if (refreshUntil && out.length < limit) {
        const { data: refreshRows, error: eRefresh } = await base()
          .eq('impact', 'high')
          .not('predicted_at', 'is', null)
          .is('actual', null)
          .not('forecast', 'is', null)
          .gt('starts_at', startsAfter)
          .lte('starts_at', refreshUntil)
          .gte('week_start', minWeekStart)
          .limit(Math.max(0, limit - out.length));
        if (eRefresh) throw new Error(eRefresh.message);
        for (const row of refreshRows ?? []) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          out.push(row);
        }
      }

      const remaining = Math.max(0, limit - out.length);
      if (remaining > 0) {
        const { data, error: e2 } = await base()
          .not('predicted_at', 'is', null)
          .is('prediction_about', null)
          .not('forecast', 'is', null)
          .limit(remaining);
        if (e2) throw new Error(e2.message);
        for (const row of data ?? []) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          out.push(row);
        }
      }

      return out;
    },
    clearPredictions: async (ids: string[]) => {
      if (!ids.length) return;
      const { error } = await db.from('economic_events').update(PREDICTION_CLEAR).in('id', ids);
      if (error) throw new Error(error.message);
    },
    loadHistory: async ({ currencies, titles, maxPerKey = HISTORY_PER_EVENT }: {
      currencies: string[];
      titles: string[];
      maxPerKey?: number;
    }) => {
      if (!currencies.length || !titles.length) return [];
      const { data, error } = await db
        .from('economic_events')
        .select('currency,title,starts_at,actual,forecast')
        .in('currency', currencies)
        .in('title', titles)
        .not('actual', 'is', null)
        .order('starts_at', { ascending: false })
        .limit(Math.max(500, currencies.length * titles.length * maxPerKey));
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

  return jsonResponse(result, 200, req);
});
