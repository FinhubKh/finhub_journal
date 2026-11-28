import { requestError } from './status.js';
import { indicatorRows } from './transforms.js';

/**
 * FRED observations → macro_indicators rows. Pure: the Edge Function does the fetch.
 * API: https://fred.stlouisfed.org/docs/api/fred/series_observations.html
 */

export const FRED_OBSERVATIONS_URL = 'https://api.stlouisfed.org/fred/series/observations';

export function fredObservationsUrl(seriesId, apiKey, observationStart) {
  const query = [
    ['series_id', seriesId],
    ['api_key', apiKey],
    ['file_type', 'json'],
    ['observation_start', observationStart],
  ].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `${FRED_OBSERVATIONS_URL}?${query}`;
}

/**
 * fetchObservations for runMacroSync: getJson(url) does the request (edge.ts fetchJson). Any
 * fetch or HTTP error is rethrown as "FRED request failed for <id> (…)", without the URL.
 */
export function fredObservationsFetcher(getJson, apiKey) {
  return async (seriesId, observationStart) => {
    try {
      return await getJson(fredObservationsUrl(seriesId, apiKey, observationStart));
    } catch (e) {
      throw requestError('FRED', seriesId, e);
    }
  };
}

/** FRED JSON → [{ date, value }] ascending; missing values ('.') are dropped. */
export function parseFredObservations(json) {
  if (!json || !Array.isArray(json.observations)) {
    throw new Error(json?.error_message || 'FRED response has no observations');
  }
  return json.observations
    .filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o?.date ?? '') && o.value !== '.' && o.value !== '')
    .map((o) => ({ date: o.date, value: Number(o.value) }))
    .filter((o) => Number.isFinite(o.value))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** One series' FRED JSON → macro_indicators rows (source 'fred:<id>'). */
export function fredRows(entry, json) {
  return indicatorRows(entry, parseFredObservations(json), `fred:${entry.seriesId}`);
}
