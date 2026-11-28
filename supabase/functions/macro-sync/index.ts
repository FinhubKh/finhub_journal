// ============================================================
// FinhubKH Journal — macro-sync Edge Function
// Daily (pg_cron + pg_net): load the series in ../_shared/markets/macroSeries.js (BIS policy
// rates, no key; FRED for the other indicators), transform them and upsert
// public.macro_indicators; pairs without a series are taken from saved economic_events
// actuals. One failing series is skipped and reported in public.market_sync_status.
// The logic is in ../_shared/markets/*.js (unit tested in Vitest).
// Called by the cron job only, with the x-sync-secret header (MARKETS_SYNC_SECRET).
// Without the FRED_API_KEY function secret it skips FRED, still writes the BIS and calendar
// values, and records "FRED_API_KEY not set" in market_sync_status.
// ============================================================

import { serviceClient } from '../_shared/auth.ts';
import { jsonResponse } from '../_shared/cors.ts';
import { bisDataUrl } from '../_shared/markets/bis.js';
import { fetchJson, fetchText, statusRecorder } from '../_shared/markets/edge.ts';
import { fredObservationsUrl } from '../_shared/markets/fred.js';
import { runMacroSync } from '../_shared/markets/macroSync.js';
import { secretMatches } from '../_shared/markets/secret.js';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
  if (!secretMatches(req.headers.get('x-sync-secret'), Deno.env.get('MARKETS_SYNC_SECRET'))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }
  const apiKey = Deno.env.get('FRED_API_KEY') ?? '';

  const db = serviceClient();
  const result = await runMacroSync({
    fetchBisCsv: (key: string, start: string) => fetchText(bisDataUrl(key, start), 20_000),
    fetchObservations: apiKey
      ? (seriesId: string, start: string) => fetchJson(fredObservationsUrl(seriesId, apiKey, start), 20_000)
      : null,
    loadCalendarEvents: async ({ currencies, titles }: { currencies: string[]; titles: string[] }) => {
      const { data, error } = await db
        .from('economic_events')
        .select('currency,title,starts_at,actual')
        .in('currency', currencies)
        .in('title', titles)
        .not('actual', 'is', null)
        .order('starts_at', { ascending: false })
        .limit(1000);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    upsertRows: async (rows: Record<string, unknown>[]) => {
      const updatedAt = new Date().toISOString();
      const { error } = await db
        .from('macro_indicators')
        .upsert(rows.map((r) => ({ ...r, updated_at: updatedAt })), { onConflict: 'currency,indicator,period' });
      if (error) throw new Error(error.message);
    },
    recordStatus: statusRecorder(db, 'macro'),
  });
  // The run never throws and records its outcome in market_sync_status; the body repeats it.
  return jsonResponse(result);
});
