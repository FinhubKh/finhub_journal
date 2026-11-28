// Deno-only helpers for the markets sync functions. Kept thin: the logic is in the tested .js
// modules next to this file.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

/** An HTTP error: `status`, and `detail` (FRED's error_message) for status.js requestError. */
function httpError(status: number, detail = ''): Error {
  return Object.assign(new Error(detail || `HTTP ${status}`), { status, detail });
}

/**
 * GET a JSON document with a timeout (one attempt). FRED error bodies keep their message.
 * Network errors (TypeError, TimeoutError) are thrown as fetch throws them, URL included:
 * callers that use a key reword them (fred.js fredObservationsFetcher).
 */
export async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = body && typeof body === 'object' && 'error_message' in body ? String(body.error_message) : '';
    throw httpError(res.status, message);
  }
  return body;
}

/** GET a text document (BIS CSV) with a timeout (one attempt). */
export async function fetchText(url: string, timeoutMs: number): Promise<string> {
  const res = await fetch(url, {
    headers: { Accept: 'text/csv' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw httpError(res.status);
  return res.text();
}

/** recordStatus for runCalendarSync / runMacroSync: upserts this job's market_sync_status row. */
export function statusRecorder(db: SupabaseClient, job: 'economic-calendar' | 'macro') {
  return async (patch: Record<string, unknown>) => {
    const { error } = await db.from('market_sync_status').upsert({ job, ...patch }, { onConflict: 'job' });
    if (error) throw new Error(error.message);
  };
}
