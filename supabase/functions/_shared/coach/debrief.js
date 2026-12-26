/**
 * Writes one claimed coach_debriefs row and returns the column update (spec: "Debrief generation",
 * "Status transitions"). The claim (SQL) already set status='running' and attempts += 1.
 * The update never carries `updated_at`: the coach_debriefs_before_update trigger stamps it from the database clock.
 */
import { addDaysIso } from './dates.js';
import { symbolWords } from './factcheck.js';
import { computeGrade } from './grade.js';
import { detectBehavioralLeaks } from './leaks.js';
import { DAILY_DEBRIEF_SCHEMA, WEEKLY_DEBRIEF_SCHEMA } from './llm.js';
import { buildDebriefPrompt, slimStats, tokenBudget } from './prompts.js';
import { buildAdvisorBrief, buildPerformanceSummary } from './stats.js';
import { parseJsonReply, validateDebrief } from './validate.js';

export const MAX_ATTEMPTS = 3;
export const BACKOFF_MINUTES = [5, 30];
export const BASELINE_DAYS = 30;

/**
 * `code` is a short machine-readable reason stored in `error` and shown to the user as a label:
 * 'no_trades', 'ai_unavailable', 'invalid_reply' or 'internal'. Details go to the log, never the row.
 */
export function failureUpdate(row, code, now = new Date()) {
  const base = { error: String(code || 'internal').slice(0, 500), claimed_at: null };
  const isRewrite = Boolean(row.content);
  if (row.attempts < MAX_ATTEMPTS) {
    const minutes = BACKOFF_MINUTES[Math.max(0, Math.min(row.attempts, BACKOFF_MINUTES.length) - 1)];
    return {
      ...base,
      status: isRewrite ? 'stale' : 'pending',
      next_attempt_at: new Date(now.getTime() + minutes * 60_000).toISOString(),
    };
  }
  // A rewrite that keeps failing keeps its old text; the extra regeneration caps re-flagging.
  if (isRewrite) return { ...base, status: 'ready', regenerations: (row.regenerations || 0) + 1 };
  return { ...base, status: 'failed' };
}

function notesQuery(stats) {
  const worst = (rows) => [...(rows || [])].sort((a, b) => a.pnl - b.pnl)[0]?.name;
  return ['mistakes, emotions and rule breaks', worst(stats.by_session), worst(stats.by_symbol), worst(stats.by_model)]
    .filter(Boolean)
    .join(' ');
}

function modelFailure(row, reply, now) {
  console.error('coach debrief: model call failed', { debrief: row.id, status: reply.status, error: reply.body?.error });
  return failureUpdate(row, 'ai_unavailable', now);
}

function addUsage(total, usage) {
  return {
    prompt_tokens: (total?.prompt_tokens || 0) + (Number(usage?.prompt_tokens) || 0),
    completion_tokens: (total?.completion_tokens || 0) + (Number(usage?.completion_tokens) || 0),
  };
}

export async function generateDebrief(row, deps, now = new Date()) {
  try {
    const trades = await deps.loadTrades(row.period_start, row.period_end);
    if (!trades.length) {
      // The old text (a rewrite of a day whose trades were all deleted) must not outlive them. `trade_ids` is
      // not a column: it lives inside `content`, which goes with it. All of these columns are nullable.
      return { status: 'failed', error: 'no_trades', content: null, grade: null, stats_snapshot: null, trade_count: 0, claimed_at: null };
    }
    const baselineTrades = await deps.loadTrades(addDaysIso(row.period_start, -BASELINE_DAYS), addDaysIso(row.period_start, -1));
    const highImpactEvents = typeof deps.loadHighImpactEvents === 'function'
      ? await deps.loadHighImpactEvents(row.period_start, row.period_end).catch(() => [])
      : [];
    const stats = buildPerformanceSummary(trades, { from_date: row.period_start, to_date: row.period_end });
    const baseline = buildPerformanceSummary(baselineTrades);
    const leaks = detectBehavioralLeaks(trades, highImpactEvents);
    const grade = computeGrade({ period: stats, baseline, leaks });
    const previousFocus = await deps.loadPreviousFocus();
    const notes = row.kind === 'weekly' ? await deps.searchNotes(notesQuery(stats)) : [];

    const prompt = buildDebriefPrompt({
      kind: row.kind,
      language: deps.language,
      timeZone: deps.timeZone,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      stats,
      baseline,
      grade,
      trades,
      previousFocus,
      notes: notes.slice(0, 5),
      leaks,
    });
    const maxTokens = tokenBudget(row.kind === 'weekly' ? 1400 : 900, deps.language);
    const responseSchema = row.kind === 'weekly' ? WEEKLY_DEBRIEF_SCHEMA : DAILY_DEBRIEF_SCHEMA;
    const call = async (user) => {
      const reply = await deps.llm({ system: prompt.system, user, temperature: 0.15, maxTokens, responseSchema });
      // A cut-off reply is broken JSON, so it goes through validation and the correction call as usual; this only leaves a trace.
      if (reply.finish_reason === 'length') {
        console.warn('coach: reply cut off', { kind: row.kind, debrief: row.id, completion_tokens: reply.usage?.completion_tokens });
      }
      return reply;
    };
    const validateOpts = {
      kind: row.kind,
      refMap: prompt.refMap,
      hasPreviousFocus: Boolean(previousFocus),
      // Invented-trade & contradiction check: the rows the model saw, plus every other symbol and the grade criteria.
      trades: prompt.trades,
      symbols: [...(stats.by_symbol || []).map((s) => s.name), ...symbolWords(prompt.user)],
      grade,
    };

    let reply = await call(prompt.user);
    if (reply.status !== 200) return modelFailure(row, reply, now);
    let usage = addUsage(null, reply.usage);
    let check = validateDebrief(parseJsonReply(reply.content), validateOpts);

    if (!check.ok) {
      reply = await call(`${prompt.user}\n\nYour previous reply was rejected:\n- ${check.errors.join('\n- ')}\nReturn the corrected JSON only.`);
      if (reply.status !== 200) return modelFailure(row, reply, now);
      usage = addUsage(usage, reply.usage);
      check = validateDebrief(parseJsonReply(reply.content), validateOpts);
      if (!check.ok) {
        console.error('coach debrief: invalid reply after correction', { debrief: row.id, errors: check.errors });
        return failureUpdate(row, 'invalid_reply', now);
      }
    }

    const isRewrite = Boolean(row.content);
    return {
      status: 'ready',
      content: check.value,
      grade: grade.grade,
      stats_snapshot: {
        period: slimStats(stats),
        baseline: baseline.trade_count > 0 ? buildAdvisorBrief(baseline).overview : null,
        grade_score: grade.score,
        grade_reasons: grade.reasons,
        leaks,
      },
      trade_count: trades.length,
      model: reply.model || deps.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      error: null,
      claimed_at: null,
      regenerations: isRewrite ? (row.regenerations || 0) + 1 : row.regenerations || 0,
      seen_at: isRewrite ? null : row.seen_at,
    };
  } catch (err) {
    console.error('coach debrief: unexpected error', { debrief: row.id, error: err?.message || String(err) });
    return failureUpdate(row, 'internal', now);
  }
}
