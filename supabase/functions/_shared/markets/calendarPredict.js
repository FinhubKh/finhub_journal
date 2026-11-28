import { dateInZone } from './dates.js';
import { weekStartOf } from './feed.js';
import { DEFAULT_GEMINI_MODEL, requestGeminiPredictions } from './gemini.js';
import { errorText, failurePatch, successPatch } from './status.js';

export const NO_GEMINI_KEY = 'GEMINI_API_KEY not set';
export const DEFAULT_BATCH_SIZE = 15;
export const DEFAULT_CONCURRENCY = 3;
export const MAX_EVENTS_PER_RUN = 100;

const FEED_ZONE = 'America/New_York';
const VALID_BIASES = new Set(['bullish', 'bearish', 'neutral']);
const VALID_CONFIDENCE = new Set(['low', 'medium', 'high']);

/** Normalize and validate one Gemini prediction row; returns null if unusable. */
export function sanitizePrediction(raw, allowedIds, model, predictedAtIso) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id || !allowedIds.has(id)) return null;

  const prediction = typeof raw.prediction === 'string' ? raw.prediction.replace(/\s+/g, ' ').trim().slice(0, 48) : '';
  if (!prediction) return null;

  const rawBias = typeof raw.bias === 'string' ? raw.bias.trim().toLowerCase() : '';
  const bias = VALID_BIASES.has(rawBias) ? rawBias : 'neutral';

  const rawConf = typeof raw.confidence === 'string' ? raw.confidence.trim().toLowerCase() : '';
  const confidence = VALID_CONFIDENCE.has(rawConf) ? rawConf : 'medium';

  const rawRationale = typeof raw.rationale === 'string' ? raw.rationale.replace(/\s+/g, ' ').trim() : '';
  const rationale = rawRationale.length > 400 ? `${rawRationale.slice(0, 397)}...` : rawRationale;

  return {
    id,
    prediction,
    bias,
    confidence,
    rationale: rationale || null,
    model,
    predicted_at: predictedAtIso,
  };
}

/** Group up to `maxPerKey` recent actuals by "CURRENCY|Title". */
export function indexHistoryByEventKey(rows, maxPerKey = 3) {
  const map = {};
  for (const row of rows || []) {
    if (!row?.currency || !row?.title || !row?.actual) continue;
    const key = `${row.currency}|${row.title}`;
    if (!map[key]) map[key] = [];
    if (map[key].length < maxPerKey) {
      map[key].push({ date: String(row.starts_at || '').slice(0, 10), actual: row.actual });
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
 * Daily prediction run. Only queries events where predicted_at IS NULL so each event is
 * predicted once and stored in Postgres without repeating Gemini calls.
 */
export async function runCalendarPredict({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  loadPendingEvents,
  loadHistory,
  loadMacro,
  generateBatch,
  savePredictions,
  recordStatus,
  batchSize = DEFAULT_BATCH_SIZE,
  concurrency = DEFAULT_CONCURRENCY,
  maxEvents = MAX_EVENTS_PER_RUN,
  now = () => new Date(),
}) {
  const runAt = now();
  const predictedAtIso = runAt.toISOString();

  if (!apiKey) {
    try {
      await recordStatus(failurePatch(NO_GEMINI_KEY, runAt));
    } catch {
      // Status table unreachable; still return failure payload.
    }
    return { ok: false, error: NO_GEMINI_KEY };
  }

  try {
    const minWeekStart = weekStartOf(dateInZone(runAt.getTime(), FEED_ZONE));
    const pending = await loadPendingEvents({ minWeekStart, limit: maxEvents });

    if (pending.length === 0) {
      await recordStatus(successPatch(runAt));
      return { ok: true, pending: 0, predicted: 0, saved: 0, model, failures: [] };
    }

    const currencies = [...new Set(pending.map((e) => e.currency))];
    const titles = [...new Set(pending.map((e) => e.title))];
    const [historyRows, macroRows] = await Promise.all([
      loadHistory({ currencies, titles }).catch(() => []),
      loadMacro({ currencies }).catch(() => []),
    ]);

    const historyByKey = indexHistoryByEventKey(historyRows);
    const macroByCurrency = indexLatestMacro(macroRows);
    const batches = chunk(pending, batchSize);
    const seenIds = new Set();
    const failuresByBatch = new Array(batches.length).fill(null);
    let predicted = 0;
    let saved = 0;
    let nextIndex = 0;

    async function processBatch(i) {
      const batch = batches[i];
      const allowedIds = new Set(batch.map((e) => e.id));
      try {
        const out = await (generateBatch
          ? generateBatch({ apiKey, model, events: batch, historyByKey, macroByCurrency })
          : requestGeminiPredictions({ apiKey, model, events: batch, historyByKey, macroByCurrency }));
        const rawList = Array.isArray(out) ? out : out?.predictions;
        const usedModel = (!Array.isArray(out) && out?.model) || model;
        const batchRows = [];
        for (const item of rawList || []) {
          const clean = sanitizePrediction(item, allowedIds, usedModel, predictedAtIso);
          if (clean && !seenIds.has(clean.id)) {
            seenIds.add(clean.id);
            batchRows.push(clean);
          }
        }
        if (batchRows.length > 0) {
          const saveResult = await savePredictions(batchRows);
          predicted += batchRows.length;
          saved += Number(saveResult?.saved ?? batchRows.length);
        }
      } catch (err) {
        failuresByBatch[i] = `batch ${i + 1}: ${errorText(err)}`;
      }
    }

    const workerCount = Math.max(1, Math.min(concurrency, batches.length));
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIndex < batches.length) {
          const idx = nextIndex++;
          await processBatch(idx);
        }
      }),
    );

    const failures = failuresByBatch.filter(Boolean);
    if (predicted === 0 && failures.length > 0) {
      const message = errorText(failures.join('; '));
      await recordStatus(failurePatch(message, runAt));
      return { ok: false, pending: pending.length, predicted: 0, saved: 0, model, error: message, failures };
    }

    const warning = failures.length > 0 ? errorText(failures.join('; ')) : null;
    await recordStatus(successPatch(runAt, warning));
    return { ok: true, pending: pending.length, predicted, saved, model, failures };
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
