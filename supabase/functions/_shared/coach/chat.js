/** One coach chat turn (spec: "Chat"). */
import { addDaysIso } from './dates.js';
import { detectBehavioralLeaks } from './leaks.js';
import { buildPlaybookAudit, buildPreSessionBrief } from './playbook.js';
import { buildChatPrompt, tokenBudget } from './prompts.js';
import { parseQuestion } from './question.js';
import { buildPerformanceSummary } from './stats.js';
import { stripFences } from './validate.js';

export const COACH_DAILY_MESSAGE_LIMIT = 40;
export const COACH_MAX_MESSAGE_CHARS = 1000;
export const CHAT_HISTORY = 10;
export const CHAT_NOTES = 6;
const CHAT_MAX_TOKENS = 600;

async function discardMessage(deps, id) {
  try {
    await deps.deleteMessage(id);
  } catch (err) {
    console.error('coach chat: could not delete a message', { id, error: err?.message || String(err) });
  }
}

/** Everything after the question is saved. Anything but a 200 here makes the caller delete the question. */
async function finishTurn({ text, language, threadDebrief, history }, deps) {
  // The question is already saved, so this count includes it: the 41st message is the first one refused.
  if ((await deps.countUserMessagesToday()) > COACH_DAILY_MESSAGE_LIMIT) {
    return { status: 429, body: { error: 'coach_daily_limit' } };
  }

  const from30d = addDaysIso(deps.today, -30);
  const [debriefs, symbols, recent, highImpactEvents] = await Promise.all([
    threadDebrief ? Promise.resolve([threadDebrief]) : deps.loadLatestDebriefs(),
    deps.loadSymbols(),
    deps.loadTrades(from30d, deps.today),
    typeof deps.loadHighImpactEvents === 'function'
      ? deps.loadHighImpactEvents(from30d, deps.today).catch(() => [])
      : Promise.resolve([]),
  ]);
  const stats = buildPerformanceSummary(recent);
  const leaks = detectBehavioralLeaks(recent, highImpactEvents);
  const todayTrades = recent.filter((t) => String(t.date || '').slice(0, 10) === deps.today);
  const todayStats = todayTrades.length
    ? buildPerformanceSummary(todayTrades, { from_date: deps.today, to_date: deps.today })
    : null;
  const todayLeaks = todayTrades.length ? detectBehavioralLeaks(todayTrades, highImpactEvents) : null;
  const propReadiness = recent.length
    ? buildPlaybookAudit(recent, highImpactEvents, { key: '30d', from: from30d, to: deps.today }).prop_readiness
    : null;
  const preSession = buildPreSessionBrief({
    trades: recent,
    economicEvents: highImpactEvents,
    latestDebrief: debriefs[0] || null,
    todayIso: deps.today,
    timeZone: deps.timeZone,
  });

  const parsed = parseQuestion(text, { today: deps.today, symbols });
  let trades = [];
  if (parsed.range || parsed.symbols.length) {
    const pool = parsed.range ? await deps.loadTrades(parsed.range.from, parsed.range.to) : recent;
    trades = parsed.symbols.length ? pool.filter((t) => parsed.symbols.includes(t.symbol)) : pool;
  } else if (threadDebrief) {
    trades = await deps.loadTrades(threadDebrief.period_start, threadDebrief.period_end);
  }

  const notes = await deps.searchNotes(text);
  const prompt = buildChatPrompt({
    language,
    timeZone: deps.timeZone,
    debriefs,
    stats,
    trades,
    notes: notes.slice(0, CHAT_NOTES),
    history,
    question: text,
    leaks,
    todayStats,
    todayLeaks,
    preSession,
    propReadiness,
  });
  const reply = await deps.llm({ system: prompt.system, user: prompt.user, temperature: 0.2, maxTokens: tokenBudget(CHAT_MAX_TOKENS, language) });
  if (reply.finish_reason === 'length') {
    // The answer is still saved and shown: a cut-off chat reply is readable, just short.
    console.warn('coach: reply cut off', { route: 'chat', completion_tokens: reply.usage?.completion_tokens });
  }
  const answer = reply.status === 200 ? stripFences(reply.content) : '';
  if (!answer) return { status: 503, body: { error: 'coach_offline' } };

  await deps.saveAssistantMessage(answer);
  return { status: 200, body: { reply: answer } };
}

/**
 * The question is saved before the daily limit is counted, so parallel requests cannot all slip
 * under the limit. A question that is refused, or that the coach could not answer, is deleted again.
 */
export async function answerChat({ message, language, threadDebrief = null }, deps) {
  const text = String(message || '').trim();
  if (!text) return { status: 400, body: { error: 'message_required' } };
  if (text.length > COACH_MAX_MESSAGE_CHARS) return { status: 400, body: { error: 'message_too_long' } };

  const history = await deps.loadThread(CHAT_HISTORY); // before the insert, so it never holds this question
  const messageId = await deps.saveUserMessage(text);
  let kept = false;
  try {
    const result = await finishTurn({ text, language, threadDebrief, history }, deps);
    kept = result.status === 200;
    return result;
  } finally {
    if (!kept) await discardMessage(deps, messageId);
  }
}
