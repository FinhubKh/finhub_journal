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

const EVENT_SELECT = [
  BASE_EVENT_SELECT,
  'prediction',
  'prediction_bias',
  'prediction_confidence',
  'prediction_rationale',
  'predicted_at',
].join(',');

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

async function getEventRows(querySuffix) {
  const select = eventSelectMode === 'full' ? EVENT_SELECT : BASE_EVENT_SELECT;
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/economic_events?select=${select}&${querySuffix}`, {
    headers: authHeaders(getToken()),
  });
  if (res.ok) return res.json();
  const err = await responseError(res);
  // Fall back gracefully if the prediction migration hasn't been applied on Supabase yet.
  if (
    eventSelectMode === 'full'
    && res.status === 400
    && /prediction|does not exist|schema cache/i.test(err.message)
  ) {
    eventSelectMode = 'base';
    return getRows(`economic_events?select=${BASE_EVENT_SELECT}&${querySuffix}`);
  }
  throw err;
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
