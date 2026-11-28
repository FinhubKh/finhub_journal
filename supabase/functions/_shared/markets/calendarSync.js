import { parseForexFactoryFeed } from './feed.js';
import { errorText, failurePatch, successPatch } from './status.js';

/**
 * One economic-calendar-sync run. All I/O is injected so the run is testable:
 *   fetchFeed()                     → raw feed JSON (one attempt; the next run retries)
 *   replaceWeek(weekStart, events)  → calls public.replace_economic_week
 *   recordStatus(patch)             → upserts this job's market_sync_status row
 * Any fetch or parse failure changes no events; the error is recorded instead.
 * Resolves { ok, weekStart?, events?, result?, error? }; never throws.
 */
export async function runCalendarSync({ fetchFeed, replaceWeek, recordStatus, now = () => new Date() }) {
  try {
    const { weekStart, events } = parseForexFactoryFeed(await fetchFeed());
    const result = await replaceWeek(weekStart, events);
    await recordStatus(successPatch(now()));
    return { ok: true, weekStart, events: events.length, result };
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
