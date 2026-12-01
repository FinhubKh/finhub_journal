import { dateInZone } from './dates.js';
import { weekStartOf } from './feed.js';
import { compareReleaseValues, parseReleaseValue } from './consensus.js';
import { DEFAULT_GEMINI_MODEL, VS_CONSENSUS, publicAiErrorText, requestGeminiPredictions } from './gemini.js';
import { errorText, failurePatch, successPatch } from './status.js';

export const NO_GEMINI_KEY = 'GEMINI_API_KEY not set';
export const DEFAULT_BATCH_SIZE = 15;
export const DEFAULT_CONCURRENCY = 3;
export const MAX_EVENTS_PER_RUN = 100;
/** No new batch starts after this long (the Edge Function wall-clock limit is 150 s). */
export const RUN_DEADLINE_MS = 100_000;
export const PREDICTABLE_IMPACTS = Object.freeze(['high', 'medium', 'low']);
/** Same-series actuals fed into the model (newest first). */
export const HISTORY_PER_EVENT = 12;
/** Re-predict high-impact rows that start within this window. */
export const REFRESH_WITHIN_MS = 6 * 60 * 60 * 1000;
/** Only refresh if the first prediction was made at least this long before release. */
export const REFRESH_MIN_LEAD_MS = 10 * 60 * 60 * 1000;

const FEED_ZONE = 'America/New_York';
const VALID_BIASES = new Set(['bullish', 'bearish', 'neutral']);
const VALID_CONFIDENCE = new Set(['low', 'medium', 'high']);
const VALID_VS_CONSENSUS = new Set(VS_CONSENSUS);
const MAX_PREDICTION = 48;
const MAX_RATIONALE = 400;
const MAX_SOURCES = 8;
const MAX_ABOUT = 1200;
const MAX_IMPACT = 1200;
const MAX_WHY = 2000;

/**
 * What "still waiting for a prediction" means at `now`, for the database query: events of the
 * current Forex Factory week (US Eastern) or later that start after `now`, in these impacts.
 * isPendingPrediction applies the same rule (plus no prediction, no actual, a forecast).
 */
export function pendingCriteria(now) {
  return {
    minWeekStart: weekStartOf(dateInZone(now.getTime(), FEED_ZONE)),
    startsAfter: now.toISOString(),
    impacts: [...PREDICTABLE_IMPACTS],
  };
}

/**
 * True when `event` should be predicted: not predicted yet, no actual, a non-blank forecast,
 * a predictable impact, starts strictly after `criteria.startsAfter`, and its week is
 * `criteria.minWeekStart` or later.
 */
export function isPendingPrediction(event, criteria) {
  if (!event || typeof event !== 'object') return false;
  if (event.predicted_at != null || event.actual != null) return false;
  if (typeof event.forecast !== 'string' || event.forecast.trim() === '') return false;
  if (!criteria.impacts.includes(event.impact)) return false;
  const startsMs = Date.parse(event.starts_at);
  if (!Number.isFinite(startsMs) || startsMs <= Date.parse(criteria.startsAfter)) return false;
  return typeof event.week_start === 'string' && event.week_start >= criteria.minWeekStart;
}

/**
 * True when `event` needs rich-field backfill: core prediction stored, analysis fields still empty.
 * No future `starts_at` or current-week guard — backfill includes past releases.
 */
export function isPendingEnrichment(event) {
  if (!event || typeof event !== 'object') return false;
  if (event.predicted_at == null) return false;
  if (typeof event.forecast !== 'string' || event.forecast.trim() === '') return false;
  const about = event.prediction_about;
  if (about != null && (typeof about !== 'string' || about.trim() !== '')) return false;
  return PREDICTABLE_IMPACTS.includes(event.impact);
}

/**
 * High-impact events that already have a prediction but start soon: clear and re-run with
 * fresher history/macro so a dawn prediction is not left stale into the print.
 */
export function isPendingRefresh(event, now = new Date()) {
  if (!event || typeof event !== 'object') return false;
  if (event.impact !== 'high') return false;
  if (event.predicted_at == null || event.actual != null) return false;
  if (typeof event.forecast !== 'string' || event.forecast.trim() === '') return false;
  const startsMs = Date.parse(event.starts_at);
  const predictedMs = Date.parse(event.predicted_at);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(startsMs) || !Number.isFinite(predictedMs) || !Number.isFinite(nowMs)) return false;
  if (startsMs <= nowMs) return false;
  if (startsMs - nowMs > REFRESH_WITHIN_MS) return false;
  return startsMs - predictedMs >= REFRESH_MIN_LEAD_MS;
}

/** The run's deadline on the injected clock: `expired()` once `budgetMs` has passed since `startMs`. */
export function createDeadline(now, budgetMs = RUN_DEADLINE_MS, startMs = now().getTime()) {
  const elapsed = () => now().getTime() - startMs;
  return {
    expired: () => elapsed() >= budgetMs,
    remainingMs: () => Math.max(0, budgetMs - elapsed()),
  };
}

/** Status warning when the deadline stopped the run before every batch had started. */
export function timeLimitWarning(started, total) {
  return `Stopped after ${started} of ${total} batches (time limit)`;
}

// Bidi controls and zero-width characters are removed; other control characters become spaces.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/g;
const URL_LIKE = /\b[a-z][a-z0-9+.-]*:\/\/\S*|\bwww\.\S+/gi;

/** Model text made safe to show: no control/bidi characters, no URLs, single spaces. */
function cleanModelText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(INVISIBLE, '')
    .replace(CONTROL, ' ')
    .replace(URL_LIKE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clipText(raw, max) {
  const t = cleanModelText(raw);
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 3)}...` : t;
}

export function sanitizeSources(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const title = cleanModelText(item.title).slice(0, 160);
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!title || !/^https?:\/\//i.test(url)) continue;
    try {
      const u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      out.push({ title, url: u.toString() });
    } catch {
      continue;
    }
    if (out.length >= MAX_SOURCES) break;
  }
  return out.length ? out : null;
}

/**
 * The stored prediction for the model's call against consensus, or null when the row is unusable.
 * There is no column for the call, so it is kept in `prediction` (no migration):
 * - "in_line": the event's forecast itself, whatever number the model wrote;
 * - "above" / "below": the model's number. When the forecast is a number, the prediction must be a
 *   number with the same unit and suffix, no more decimals than the forecast or previous print,
 *   and on the side of the forecast the call names. A copied forecast or a contradiction is
 *   dropped, so the next daily run predicts the event again.
 * The frontend recovers the call by comparing prediction with prediction_forecast
 * (src/lib/economicCalendar.js predictionVsConsensus, via compareReleaseValues).
 */
function predictionForCall(vs, rawPrediction, event) {
  if (vs === 'in_line') return event.forecast;
  const prediction = cleanModelText(rawPrediction).slice(0, MAX_PREDICTION).trim();
  if (!prediction) return null;
  const forecast = parseReleaseValue(event.forecast);
  if (!forecast) return prediction; // qualitative forecast: the model's words as they are
  const value = parseReleaseValue(prediction);
  if (!value || value.kind !== forecast.kind || value.suffix !== forecast.suffix) return null;
  const previous = parseReleaseValue(event.previous ?? '');
  const sameUnitPrevious = previous && previous.suffix === forecast.suffix ? previous.decimals : 0;
  if (value.decimals > Math.max(forecast.decimals, sameUnitPrevious)) return null;
  const relation = compareReleaseValues(prediction, event.forecast);
  // null here means a "<" / ">" bound leaves the order open: the model's call stands.
  if (relation !== null && relation !== vs) return null;
  return prediction;
}

/**
 * Normalize and validate one model prediction row; returns null if unusable. `eventsById` maps
 * the batch's ids to its events: unknown ids, events without a forecast, and rows with an
 * invalid vs_consensus, bias or confidence are dropped (never coerced). `prediction` encodes the
 * call against consensus (predictionForCall). `forecast` is the event's forecast the prediction
 * was made from (save_economic_predictions stores it as prediction_forecast).
 */
export function sanitizePrediction(raw, eventsById, model, predictedAtIso) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const event = id ? eventsById.get(id) : null;
  if (!event) return null;
  if (typeof event.forecast !== 'string' || event.forecast.trim() === '') return null;

  const vs = typeof raw.vs_consensus === 'string' ? raw.vs_consensus.trim().toLowerCase() : '';
  if (!VALID_VS_CONSENSUS.has(vs)) return null;

  const prediction = predictionForCall(vs, raw.prediction, event);
  if (!prediction) return null;

  const bias = typeof raw.bias === 'string' ? raw.bias.trim().toLowerCase() : '';
  if (!VALID_BIASES.has(bias)) return null;

  const confidence = typeof raw.confidence === 'string' ? raw.confidence.trim().toLowerCase() : '';
  if (!VALID_CONFIDENCE.has(confidence)) return null;

  let rawRationale = cleanModelText(raw.rationale);
  if (!rawRationale) {
    const whyText = clipText(raw.why, MAX_WHY);
    if (whyText) {
      const firstSentence = whyText.split('. ')[0];
      rawRationale = cleanModelText(firstSentence);
    }
  }
  const rationale = rawRationale.length > MAX_RATIONALE ? `${rawRationale.slice(0, MAX_RATIONALE - 3)}...` : rawRationale;

  return {
    id,
    prediction,
    bias,
    confidence,
    rationale: rationale || null,
    about: clipText(raw.about, MAX_ABOUT),
    impact: clipText(raw.impact, MAX_IMPACT),
    why: clipText(raw.why, MAX_WHY),
    sources: sanitizeSources(raw.sources),
    model,
    forecast: event.forecast,
    predicted_at: predictedAtIso,
  };
}

/** Group up to `maxPerKey` recent actuals by "CURRENCY|Title" (newest first; optional then-forecast). */
export function indexHistoryByEventKey(rows, maxPerKey = HISTORY_PER_EVENT) {
  const map = {};
  for (const row of rows || []) {
    if (!row?.currency || !row?.title || !row?.actual) continue;
    const key = `${row.currency}|${row.title}`;
    if (!map[key]) map[key] = [];
    if (map[key].length < maxPerKey) {
      const item = { date: String(row.starts_at || '').slice(0, 10), actual: row.actual };
      if (typeof row.forecast === 'string' && row.forecast.trim() !== '') {
        item.forecast = row.forecast.trim();
      }
      map[key].push(item);
    }
  }
  return map;
}

/** Keep the latest observation per currency + indicator. */
export function indexLatestMacro(rows) {
  const map = {};
  for (const row of rows || []) {
    if (!row?.currency || !row?.indicator) continue;
    if (!map[row.currency]) map[row.currency] = {};
    const prev = map[row.currency][row.indicator];
    if (!prev || String(row.period) > String(prev.period)) {
      map[row.currency][row.indicator] = { period: row.period, value: row.value };
    }
  }
  return map;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Daily prediction run. Pending = isPendingPrediction (fresh) or isPendingEnrichment (backfill).
 * loadPendingEvents supplies both; unpredictable-impact and forecast-less rows are still dropped.
 * No new batch starts after the run deadline; the status then carries a "Stopped after N of M
 * batches" warning. Public status text is generic (publicAiErrorText); details go to `log` (function logs).
 */
export async function runCalendarPredict({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  fallbackModel,
  highImpactModel,
  loadPendingEvents,
  loadHistory,
  loadMacro,
  clearPredictions,
  generateBatch,
  savePredictions,
  recordStatus,
  batchSize = DEFAULT_BATCH_SIZE,
  concurrency = DEFAULT_CONCURRENCY,
  maxEvents = MAX_EVENTS_PER_RUN,
  deadlineMs = RUN_DEADLINE_MS,
  now = () => new Date(),
  log = (message) => console.error(message),
}) {
  const runAt = now();
  const predictedAtIso = runAt.toISOString();
  const deadline = createDeadline(now, deadlineMs, runAt.getTime());
  const strongModel = highImpactModel || model;

  if (!apiKey) {
    try {
      await recordStatus(failurePatch(NO_GEMINI_KEY, runAt));
    } catch {
      // Status table unreachable; still return failure payload.
    }
    return { ok: false, error: NO_GEMINI_KEY };
  }

  try {
    const criteria = pendingCriteria(runAt);
    const loaded = [...(await loadPendingEvents({
      ...criteria,
      limit: maxEvents,
      refreshUntil: new Date(runAt.getTime() + REFRESH_WITHIN_MS).toISOString(),
    }) || [])];

    const refresh = loaded.filter((e) => isPendingRefresh(e, runAt));
    if (refresh.length > 0 && clearPredictions) {
      await clearPredictions(refresh.map((e) => e.id));
      for (const e of refresh) {
        e.predicted_at = null;
        e.prediction_about = null;
      }
    }

    const pending = loaded.filter(
      (e) => isPendingPrediction(e, criteria) || isPendingEnrichment(e),
    );

    if (pending.length === 0) {
      await recordStatus(successPatch(runAt));
      return {
        ok: true,
        pending: 0,
        predicted: 0,
        saved: 0,
        refreshed: refresh.length,
        model,
        highImpactModel: strongModel,
        batches: 0,
        batchesStarted: 0,
        failures: [],
      };
    }

    const currencies = [...new Set(pending.map((e) => e.currency))];
    const titles = [...new Set(pending.map((e) => e.title))];
    const [historyRows, macroRows] = await Promise.all([
      loadHistory({ currencies, titles, maxPerKey: HISTORY_PER_EVENT }).catch(() => []),
      loadMacro({ currencies }).catch(() => []),
    ]);

    const historyByKey = indexHistoryByEventKey(historyRows, HISTORY_PER_EVENT);
    const macroByCurrency = indexLatestMacro(macroRows);
    // High-impact first, own batches → stronger model + more thinking.
    const high = pending.filter((e) => e.impact === 'high');
    const rest = pending.filter((e) => e.impact !== 'high');
    const batches = [
      ...chunk(high, batchSize).map((events) => ({ events, highImpact: true })),
      ...chunk(rest, batchSize).map((events) => ({ events, highImpact: false })),
    ];
    const seenIds = new Set();
    const failuresByBatch = new Array(batches.length).fill(null);
    const allowFallback = () => !deadline.expired();
    let predicted = 0;
    let saved = 0;
    let nextIndex = 0;
    let started = 0;

    async function processBatch(i) {
      const { events: batch, highImpact } = batches[i];
      const eventsById = new Map(batch.map((e) => [e.id, e]));
      const batchModel = highImpact ? strongModel : model;
      const args = {
        apiKey,
        model: batchModel,
        fallbackModel,
        events: batch,
        historyByKey,
        macroByCurrency,
        thinkingLevel: highImpact ? 'medium' : 'low',
        allowFallback,
      };
      let out;
      try {
        out = await (generateBatch ? generateBatch(args) : requestGeminiPredictions(args));
      } catch (err) {
        failuresByBatch[i] = `batch ${i + 1}: ${publicAiErrorText(err)}`;
        log(`economic-calendar-predict batch ${i + 1}: ${errorText(err?.detail || err)}`);
        return;
      }
      const rawList = Array.isArray(out) ? out : out?.predictions;
      const usedModel = (!Array.isArray(out) && out?.model) || batchModel;
      const batchRows = [];
      for (const item of rawList || []) {
        const clean = sanitizePrediction(item, eventsById, usedModel, predictedAtIso);
        if (clean && !seenIds.has(clean.id)) {
          seenIds.add(clean.id);
          batchRows.push(clean);
        }
      }
      if (batchRows.length === 0) return;
      try {
        const saveResult = await savePredictions(batchRows);
        predicted += batchRows.length;
        saved += Number(saveResult?.saved ?? batchRows.length);
      } catch (err) {
        failuresByBatch[i] = `batch ${i + 1}: saving predictions failed`;
        log(`economic-calendar-predict batch ${i + 1} save: ${errorText(err)}`);
      }
    }

    const workerCount = Math.max(1, Math.min(concurrency, batches.length));
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIndex < batches.length && !deadline.expired()) {
          const idx = nextIndex++;
          started++;
          await processBatch(idx);
        }
      }),
    );

    const failures = failuresByBatch.filter(Boolean);
    const timeLimit = started < batches.length ? timeLimitWarning(started, batches.length) : null;
    const summary = {
      pending: pending.length,
      refreshed: refresh.length,
      model,
      highImpactModel: strongModel,
      batches: batches.length,
      batchesStarted: started,
    };

    if (predicted === 0 && failures.length > 0) {
      const message = errorText([...failures, timeLimit].filter(Boolean).join('; '));
      await recordStatus(failurePatch(message, runAt));
      return { ok: false, ...summary, predicted: 0, saved: 0, error: message, failures };
    }

    const warningParts = [...failures, timeLimit].filter(Boolean);
    const warning = warningParts.length > 0 ? errorText(warningParts.join('; ')) : null;
    await recordStatus(successPatch(runAt, warning));
    return { ok: true, ...summary, predicted, saved, failures, ...(warning ? { warning } : {}) };
  } catch (err) {
    const error = errorText(err);
    try {
      await recordStatus(failurePatch(error, runAt));
    } catch {
      // Status table unreachable; still report error.
    }
    return { ok: false, error };
  }
}
