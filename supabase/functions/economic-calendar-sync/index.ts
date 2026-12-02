// ============================================================
// FinhubKH Journal — economic-calendar-sync Edge Function
// Every 15 minutes (pg_cron + pg_net): fetch the Forex Factory weekly feed and replace that
// week in public.economic_events (public.replace_economic_week). A few bad events are
// dropped and noted in public.market_sync_status; on a fetch failure or a broken feed
// nothing changes and the error goes there instead.
// The logic is in ../_shared/markets/*.js (unit tested in Vitest); this file only wires I/O.
// Called by the cron job only, with the x-sync-secret header (MARKETS_SYNC_SECRET).
// ============================================================

import { serviceClient } from '../_shared/auth.ts';
import { jsonResponse } from '../_shared/cors.ts';
import { runCalendarSync } from '../_shared/markets/calendarSync.js';
import { fetchJson, statusRecorder } from '../_shared/markets/edge.ts';
import { FF_WEEK_URL } from '../_shared/markets/feed.js';
import { secretMatches } from '../_shared/markets/secret.js';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, req);
  if (!secretMatches(req.headers.get('x-sync-secret'), Deno.env.get('MARKETS_SYNC_SECRET'))) {
    return jsonResponse({ error: 'Unauthorized' }, 401, req);
  }

  const db = serviceClient();
  const result = await runCalendarSync({
    fetchFeed: () => fetchJson(FF_WEEK_URL, 15_000),
    replaceWeek: async (weekStart: string, events: unknown[]) => {
      const { data, error } = await db.rpc('replace_economic_week', { p_week_start: weekStart, p_events: events });
      if (error) throw new Error(error.message);
      return data;
    },
    recordStatus: statusRecorder(db, 'economic-calendar'),
  });
  // The run never throws and records its outcome in market_sync_status; the body repeats it.
  return jsonResponse(result, 200, req);
});
