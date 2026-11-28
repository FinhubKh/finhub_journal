import { bisRows } from './bis.js';
import { calendarFallbackRows } from './fallback.js';
import { fredRows } from './fred.js';
import { macroSeriesList } from './macroSeries.js';
import { errorText, failurePatch, successPatch } from './status.js';
import { observationStart } from './transforms.js';

const label = (entry) => `${entry.currency} ${entry.indicator}`;

/** Recorded when the FRED_API_KEY secret is missing: FRED is skipped, BIS and the calendar still run. */
export const NO_FRED_KEY = 'FRED_API_KEY not set';

/**
 * One macro-sync run. All I/O is injected:
 *   fetchBisCsv(key, startPeriod)                 → BIS WS_CBPOL CSV text (no key needed)
 *   fetchObservations(seriesId, observationStart) → FRED JSON; null when FRED_API_KEY is not
 *                                                   set (FRED is skipped, NO_FRED_KEY recorded)
 *   loadCalendarEvents({ currencies, titles })    → saved economic_events rows
 *   upsertRows(rows)                              → upserts into macro_indicators
 *   recordStatus(patch)                           → upserts the 'macro' market_sync_status row
 * BIS and FRED series load in parallel; one failing series is skipped and reported, the rest
 * continue. Calendar pairs with no parseable actual are listed as unavailable (not an error).
 * Resolves { ok, written, failures, unavailable }; never throws.
 */
export async function runMacroSync({
  fetchBisCsv,
  fetchObservations,
  loadCalendarEvents,
  upsertRows,
  recordStatus,
  now = () => new Date(),
}) {
  const entries = macroSeriesList();
  const start = observationStart(now());
  const failures = [];
  const unavailable = [];
  let written = 0;

  const loaders = {
    bis: async (entry) => bisRows(entry, await fetchBisCsv(entry.bisKey, start)),
    fred: async (entry) => fredRows(entry, await fetchObservations(entry.seriesId, start)),
  };
  const seriesEntries = entries.filter((e) => e.kind === 'bis' || (e.kind === 'fred' && fetchObservations));
  if (!fetchObservations) failures.push(NO_FRED_KEY);
  const results = await Promise.allSettled(seriesEntries.map(async (entry) => {
    const rows = await loaders[entry.kind](entry);
    await upsertRows(rows);
    return rows.length;
  }));
  results.forEach((result, i) => {
    const entry = seriesEntries[i];
    if (result.status === 'fulfilled') written += result.value;
    else failures.push(`${label(entry)} (${entry.bisKey ?? entry.seriesId}): ${errorText(result.reason)}`);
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
        await upsertRows(rows);
        written += rows.length;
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
