import { SUPABASE_URL, authFetch, authHeaders, getToken } from './auth';
import { responseError } from '../lib/rpcError';

/**
 * Reads of the economic calendar and macro tables (public-read; written only by the sync
 * Edge Functions). Signed-out callers use the anon key, signed-in ones their token.
 */

const BASE_EVENT_SELECT = [
  'id',
  'currency',
  'title',
  'starts_at',
  'all_day',
  'tentative',
  'impact',
  'actual',
  'actual_source',
  'forecast',
  'previous',
  'week_start',
].join(',');

const PREDICTION_SELECT = [
  BASE_EVENT_SELECT,
  'prediction',
  'prediction_bias',
  'prediction_confidence',
  'prediction_rationale',
  'prediction_about',
  'prediction_impact',
  'prediction_why',
  'prediction_sources',
  'predicted_at',
].join(',');

// prediction_forecast (the forecast a prediction was made from) came with a later migration;
// without it the frontend compares the prediction with the current forecast instead.
const EVENT_SELECTS = Object.freeze({
  full: `${PREDICTION_SELECT},prediction_forecast`,
  predictions: PREDICTION_SELECT,
  base: BASE_EVENT_SELECT,
});

const MACRO_SELECT = 'currency,indicator,period,value,source';
const STATUS_SELECT = 'job,last_success_at,last_error,last_error_at';
/** PostgREST returns at most this many rows per request (Supabase max_rows). */
const PAGE_SIZE = 1000;
let eventSelectMode = 'full';

async function getRows(pathWithQuery) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/${pathWithQuery}`, { headers: authHeaders(getToken()) });
  if (!res.ok) throw await responseError(res);
  return res.json();
}

/** The next, narrower select mode after a 400 for a missing prediction column, or null. */
function fallbackSelectMode(mode, message) {
  if (mode === 'base' || !/prediction|does not exist|schema cache/i.test(message)) return null;
  return mode === 'full' && /prediction_forecast/i.test(message) ? 'predictions' : 'base';
}

async function getEventRows(querySuffix) {
  // Fall back gracefully if a prediction migration hasn't been applied on Supabase yet.
  for (;;) {
    const res = await authFetch(
      `${SUPABASE_URL}/rest/v1/economic_events?select=${EVENT_SELECTS[eventSelectMode]}&${querySuffix}`,
      { headers: authHeaders(getToken()) },
    );
    if (res.ok) return res.json();
    const err = await responseError(res);
    const next = res.status === 400 ? fallbackSelectMode(eventSelectMode, err.message) : null;
    if (!next) throw err;
    eventSelectMode = next;
  }
}

/** One economic_events row by id, or null if missing. */
export async function fetchEconomicEvent(id) {
  if (!id) return null;
  const rows = await getEventRows(`id=eq.${encodeURIComponent(id)}&limit=1`);
  return rows[0] ?? null;
}

/** Events of one Forex Factory week ('YYYY-MM-DD' Sunday), oldest first. */
export function fetchEconomicWeek(weekStart) {
  return getEventRows(`week_start=eq.${encodeURIComponent(weekStart)}&order=starts_at.asc,id.asc`);
}

/** The first stored week ('YYYY-MM-DD'), or null before the first sync. */
export async function fetchFirstEconomicWeek() {
  const rows = await getRows('economic_events?select=week_start&order=week_start.asc&limit=1');
  return rows[0]?.week_start ?? null;
}

/** High-impact events with from ≤ starts_at < to (ISO strings), oldest first. */
export function fetchHighImpactEvents(fromIso, toIso) {
  return getEventRows(
    `impact=eq.high&starts_at=gte.${encodeURIComponent(fromIso)}&starts_at=lt.${encodeURIComponent(toIso)}`
      + '&order=starts_at.asc,id.asc',
  );
}

/**
 * Recent released events that have both an actual and a Finhub Intelligent prediction
 * (for the News scorecard). Newest first, capped.
 */
export function fetchPredictionScorecardEvents({ sinceIso, limit = 120 } = {}) {
  const since = sinceIso || new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  return getEventRows(
    `actual=not.is.null&prediction=not.is.null&predicted_at=not.is.null`
      + `&starts_at=gte.${encodeURIComponent(since)}`
      + `&order=starts_at.desc,id.desc&limit=${Math.max(1, Math.min(limit, 500))}`,
  );
}

/** Every macro_indicators row, in pages of PAGE_SIZE. */
export async function fetchMacroIndicators() {
  const rows = [];
  // Advance by what came back and stop on an empty page: a server row cap below PAGE_SIZE
  // then pages correctly instead of ending after the first (short) page.
  for (let offset = 0; ; ) {
    const page = await getRows(
      `macro_indicators?select=${MACRO_SELECT}&order=currency.asc,indicator.asc,period.asc`
        + `&limit=${PAGE_SIZE}&offset=${offset}`,
    );
    if (page.length === 0) return rows;
    rows.push(...page);
    offset += page.length;
  }
}

/** A sync job's status row ('economic-calendar' | 'macro'), or null before its first run. */
export async function fetchSyncStatus(job) {
  const rows = await getRows(`market_sync_status?select=${STATUS_SELECT}&job=eq.${encodeURIComponent(job)}`);
  return rows[0] ?? null;
}
