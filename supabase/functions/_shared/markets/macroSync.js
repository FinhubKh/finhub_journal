import { bisRows } from './bis.js';
import { calendarFallbackRows } from './fallback.js';
import { fredRows } from './fred.js';
import { macroSeriesList } from './macroSeries.js';
import { errorText, failurePatch, successPatch } from './status.js';
import { observationStart } from './transforms.js';

const label = (entry) => `${entry.currency} ${entry.indicator}`;

/** ['a', 'b c'] → '("a","b c")', a PostgREST in.(…) list (quotes and backslashes escaped). */
export function postgrestInList(values) {
  return `(${values.map((v) => `"${String(v).replace(/[\\"]/g, '\\$&')}"`).join(',')})`;
}

/** Recorded when the FRED_API_KEY secret is missing: FRED is skipped, BIS and the calendar still run. */
export const NO_FRED_KEY = 'FRED_API_KEY not set';

/**
 * One macro-sync run. All I/O is injected:
 *   fetchBisCsv(key, startPeriod)                 → BIS WS_CBPOL CSV text (no key needed)
 *   fetchObservations(seriesId, observationStart) → FRED JSON; null when FRED_API_KEY is not
 *                                                   set (FRED is skipped, NO_FRED_KEY recorded)
 *   loadCalendarEvents({ currencies, titles })    → saved economic_events rows
 *   upsertRows(rows)                              → upserts into macro_indicators
 *   deleteOtherSources({ currency, indicator, sources })
 *                                                 → deletes that pair's macro_indicators rows
 *                                                   whose source is not in `sources`
 *   recordStatus(patch)                           → upserts the 'macro' market_sync_status row
 * BIS and FRED series load in parallel; one failing series is skipped and reported, the rest
 * continue. Calendar pairs with no parseable actual are listed as unavailable (not an error).
 * After a pair's rows are written, its rows from any other source are deleted, so a history
 * never mixes sources when a series id, title or provider changes. A failed clean-up is
 * reported; the written rows stay.
 * Resolves { ok, written, failures, unavailable }; never throws.
 */
export async function runMacroSync({
  fetchBisCsv,
  fetchObservations,
  loadCalendarEvents,
  upsertRows,
  deleteOtherSources,
  recordStatus,
  now = () => new Date(),
}) {
  const entries = macroSeriesList();
  const start = observationStart(now());
  const failures = [];
  const unavailable = [];
  let written = 0;

  /** Upserts one pair's rows, then removes its rows of other sources. → { count, cleanup } */
  const writePair = async (entry, rows) => {
    await upsertRows(rows);
    let cleanup = null;
    try {
      await deleteOtherSources({
        currency: entry.currency,
        indicator: entry.indicator,
        sources: [...new Set(rows.map((r) => r.source))],
      });
    } catch (e) {
      cleanup = errorText(e);
    }
    return { count: rows.length, cleanup };
  };
  const sourceId = (entry) => entry.bisKey ?? entry.seriesId ?? 'calendar';

  const loaders = {
    bis: async (entry) => bisRows(entry, await fetchBisCsv(entry.bisKey, start)),
    fred: async (entry) => fredRows(entry, await fetchObservations(entry.seriesId, start)),
  };
  const seriesEntries = entries.filter((e) => e.kind === 'bis' || (e.kind === 'fred' && fetchObservations));
  if (!fetchObservations) failures.push(NO_FRED_KEY);
  const results = await Promise.allSettled(seriesEntries.map(async (entry) => (
    writePair(entry, await loaders[entry.kind](entry))
  )));
  results.forEach((result, i) => {
    const entry = seriesEntries[i];
    if (result.status === 'rejected') {
      failures.push(`${label(entry)} (${sourceId(entry)}): ${errorText(result.reason)}`);
      return;
    }
    written += result.value.count;
    if (result.value.cleanup) failures.push(`${label(entry)} (${sourceId(entry)}): other sources not removed: ${result.value.cleanup}`);
  });

  const calendarEntries = entries.filter((e) => e.kind === 'calendar');
  try {
    const events = await loadCalendarEvents({
      currencies: [...new Set(calendarEntries.map((e) => e.currency))],
      titles: [...new Set(calendarEntries.flatMap((e) => e.titles))],
    });
    for (const entry of calendarEntries) {
      const rows = calendarFallbackRows(events, entry);
      if (rows.length === 0) {
        unavailable.push(label(entry));
        continue;
      }
      try {
        const { count, cleanup } = await writePair(entry, rows);
        written += count;
        if (cleanup) failures.push(`${label(entry)} (calendar): other sources not removed: ${cleanup}`);
      } catch (e) {
        failures.push(`${label(entry)} (calendar): ${errorText(e)}`);
      }
    }
  } catch (e) {
    failures.push(`calendar fallback: ${errorText(e)}`);
  }

  const ok = written > 0;
  const summary = failures.length ? errorText(failures.join('; ')) : null;
  const patch = ok ? successPatch(now(), summary) : failurePatch(summary || 'No macro data written', now());
  try {
    await recordStatus(patch);
  } catch (e) {
    failures.push(`status: ${errorText(e)}`);
  }
  return { ok, written, failures, unavailable };
}
