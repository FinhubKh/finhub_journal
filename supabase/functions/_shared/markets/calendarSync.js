import { droppedSummary, parseForexFactoryFeed } from './feed.js';
import { errorText, failurePatch, successPatch } from './status.js';

/**
 * One economic-calendar-sync run. All I/O is injected so the run is testable:
 *   fetchFeed()                     → raw feed JSON (one attempt; the next run retries)
 *   replaceWeek(weekStart, events)  → calls public.replace_economic_week
 *   recordStatus(patch)             → upserts this job's market_sync_status row
 * A few bad events (feed.js MAX_BAD_EVENT_SHARE) are dropped and the run still succeeds, with
 * "Dropped n of m feed events: …" as the status note (last_error on a success, as macro-sync
 * does for failed series). Any fetch or parse failure changes no events; the error is
 * recorded instead.
 * Resolves { ok, weekStart?, events?, dropped?, result?, error? }; never throws.
 */
export async function runCalendarSync({ fetchFeed, replaceWeek, recordStatus, now = () => new Date() }) {
  try {
    const { weekStart, events, dropped, total } = parseForexFactoryFeed(await fetchFeed());
    const result = await replaceWeek(weekStart, events);
    const note = droppedSummary(dropped, total);
    await recordStatus(successPatch(now(), note === null ? null : errorText(note)));
    return { ok: true, weekStart, events: events.length, dropped: dropped.length, result };
  } catch (e) {
    const error = errorText(e);
    try {
      await recordStatus(failurePatch(error, now()));
    } catch {
      // The status table is unreachable too; the response still reports the error.
    }
    return { ok: false, error };
  }
}
