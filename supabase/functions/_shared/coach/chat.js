/**
 * AI Advisor Copilot chat engine:
 * - Tool-calling agent loop + real-time SSE token streaming when Gemini is configured.
 * - Clean single-shot fallback for SEA-LION or non-streaming clients (e.g. mobile).
 */
import { addDaysIso } from './dates.js';
import { detectBehavioralLeaks } from './leaks.js';
import { buildPlaybookAudit, buildPreSessionBrief } from './playbook.js';
import { buildAgentChatSystemPrompt, buildChatPrompt, tokenBudget } from './prompts.js';
import { parseQuestion } from './question.js';
import { isClearlyOffTopic, offTopicRefusal } from './scope.js';
import { buildPerformanceSummary } from './stats.js';
import { ADVISOR_TOOL_DECLARATIONS, createToolExecutor, toolStatusLabel } from './tools.js';
import { stripFences } from './validate.js';

export const COACH_DAILY_MESSAGE_LIMIT = 40;
export const COACH_MAX_MESSAGE_CHARS = 2000;
export const CHAT_HISTORY = 14;
export const CHAT_NOTES = 6;
export const CHAT_MAX_TOKENS = 1200;
const MAX_TOOL_ROUNDS = 3;

/** Short, clean title for a newly created Copilot conversation thread. */
export function deriveThreadTitle(message) {
  const clean = String(message || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'New conversation';
  const chars = Array.from(clean);
  return chars.length > 52 ? `${chars.slice(0, 51).join('').trimEnd()}…` : clean;
}

async function discardMessage(deps, id) {
  try {
    await deps.deleteMessage(id);
  } catch (err) {
    console.error('coach chat: could not delete a message', { id, error: err?.message || String(err) });
  }
}

function historyToGeminiContents(history, question) {
  const contents = [];
  for (const m of history || []) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = String(m.content || '').trim();
    if (!text) continue;
    contents.push({ role, parts: [{ text }] });
  }
  contents.push({ role: 'user', parts: [{ text: question }] });
  return contents;
}

/**
 * Runs the Gemini tool-calling loop, then streams (or returns) the final grounded reply.
 * Returns { status: 200, answer, toolsUsed, referencedTrades } or { status: 503, error: 'coach_offline' }.
 */
async function runAgentTurn({ text, language, threadDebrief, accountName, history, onEvent }, deps) {
  const system = buildAgentChatSystemPrompt({
    language,
    timeZone: deps.timeZone,
    today: deps.today,
    accountName: accountName || deps.accountName || null,
    threadDebrief,
  });
  const maxTokens = tokenBudget(CHAT_MAX_TOKENS, language);
  const contents = historyToGeminiContents(history, text);
  const executor = createToolExecutor(deps);
  const toolsUsed = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    onEvent?.('status', { text: round === 0 ? 'Thinking…' : 'Synthesizing findings…' });
    const turn = await deps.llm.withTools({
      system,
      contents,
      tools: ADVISOR_TOOL_DECLARATIONS,
      temperature: 0.2,
      maxTokens,
    });
    if (turn.status !== 200) return { status: 503, error: 'coach_offline' };

    const calls = Array.isArray(turn.toolCalls) ? turn.toolCalls : [];
    if (!calls.length) {
      const answer = stripFences(turn.content);
      if (!answer) return { status: 503, error: 'coach_offline' };
      if (turn.finish_reason === 'length') {
        console.warn('coach: reply cut off', { route: 'chat', completion_tokens: turn.usage?.completion_tokens });
      }
      onEvent?.('delta', { text: answer });
      return {
        status: 200,
        answer,
        toolsUsed,
        referencedTrades: executor.getReferencedTrades(),
      };
    }

    // Record the model's functionCall parts verbatim so Gemini keeps any thought signatures intact.
    contents.push({ role: 'model', parts: turn.parts });

    const responseParts = await Promise.all(
      calls.map(async (call) => {
        const label = toolStatusLabel(call.name, call.args);
        onEvent?.('tool', { name: call.name, label, state: 'start' });
        let result;
        try {
          result = await executor.execute(call.name, call.args);
        } catch (err) {
          result = { error: err?.message || 'Tool execution failed' };
        }
        toolsUsed.push({ name: call.name, label });
        onEvent?.('tool', { name: call.name, label, state: 'done' });
        return {
          functionResponse: {
            name: call.name,
            response: { result },
          },
        };
      }),
    );

    contents.push({ role: 'user', parts: responseParts });

    // If this was the last allowed tool round, break and stream the final answer below.
    if (round === MAX_TOOL_ROUNDS - 1) break;

    // If we have stream support and all needed data is gathered after round 0+, check if another tool is needed
    // only when more than 0 rounds remain; on round 1+, let's stream directly if `stream` is available after one more check.
  }

  // Stream the final synthesized answer from the gathered tool responses.
  onEvent?.('status', { text: 'Writing response…' });
  const referencedTrades = executor.getReferencedTrades();
  if (referencedTrades.length) onEvent?.('trades', { trades: referencedTrades });

  let finalReply;
  if (typeof deps.llm.stream === 'function' && onEvent) {
    finalReply = await deps.llm.stream({
      system,
      contents,
      temperature: 0.2,
      maxTokens,
      onDelta: (chunk) => onEvent('delta', { text: chunk }),
    });
  } else {
    finalReply = await deps.llm({
      system,
      contents,
      temperature: 0.2,
      maxTokens,
    });
  }

  if (finalReply.finish_reason === 'length') {
    console.warn('coach: reply cut off', { route: 'chat', completion_tokens: finalReply.usage?.completion_tokens });
  }
  const answer = finalReply.status === 200 ? stripFences(finalReply.content) : '';
  if (!answer) return { status: 503, error: 'coach_offline' };
  return { status: 200, answer, toolsUsed, referencedTrades };
}

/** Single-shot fallback when tool calling is unavailable (e.g. SEA-LION only or unit test mocks). */
async function runSingleShotTurn({ text, language, threadDebrief, history, onEvent }, deps) {
  onEvent?.('status', { text: 'Loading trading context…' });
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

  onEvent?.('status', { text: 'Writing response…' });
  const maxTokens = tokenBudget(CHAT_MAX_TOKENS, language);
  const reply = (typeof deps.llm?.stream === 'function' && onEvent)
    ? await deps.llm.stream({
        system: prompt.system,
        user: prompt.user,
        temperature: 0.2,
        maxTokens,
        onDelta: (chunk) => onEvent('delta', { text: chunk }),
      })
    : await deps.llm({
        system: prompt.system,
        user: prompt.user,
        temperature: 0.2,
        maxTokens,
      });

  if (reply.finish_reason === 'length') {
    console.warn('coach: reply cut off', { route: 'chat', completion_tokens: reply.usage?.completion_tokens });
  }
  const answer = reply.status === 200 ? stripFences(reply.content) : '';
  if (!answer) return { status: 503, error: 'coach_offline' };
  if (!(typeof deps.llm?.stream === 'function' && onEvent)) {
    onEvent?.('delta', { text: answer });
  }
  return { status: 200, answer, toolsUsed: [], referencedTrades: [] };
}

/** Everything after the question is saved. Anything but a 200 here makes the caller delete the question. */
async function finishTurn({ text, language, threadDebrief, accountName, history, onEvent }, deps) {
  if ((await deps.countUserMessagesToday()) > COACH_DAILY_MESSAGE_LIMIT) {
    return { status: 429, body: { error: 'coach_daily_limit' } };
  }

  // Fast server-side scope guard: refuse obvious off-topic trivia/coding/lifestyle prompts with zero LLM spend.
  if (isClearlyOffTopic(text)) {
    const refusal = offTopicRefusal(text, language);
    onEvent?.('delta', { text: refusal });
    await deps.saveAssistantMessage(refusal);
    return { status: 200, body: { reply: refusal } };
  }

  const useAgent = Boolean(deps.llm?.supportsTools && typeof deps.llm?.withTools === 'function');
  let outcome = useAgent
    ? await runAgentTurn({ text, language, threadDebrief, accountName, history, onEvent }, deps)
    : await runSingleShotTurn({ text, language, threadDebrief, accountName, history, onEvent }, deps);

  // If Gemini tool mode failed transiently and a fallback provider exists, fall back cleanly to single-shot.
  if (useAgent && outcome.status !== 200) {
    outcome = await runSingleShotTurn({ text, language, threadDebrief, accountName, history, onEvent }, deps);
  }

  if (outcome.status !== 200) {
    return { status: 503, body: { error: outcome.error || 'coach_offline' } };
  }

  if (outcome.referencedTrades?.length) {
    onEvent?.('trades', { trades: outcome.referencedTrades });
  }
  await deps.saveAssistantMessage(outcome.answer);
  const body = { reply: outcome.answer };
  if (outcome.toolsUsed?.length) body.toolsUsed = outcome.toolsUsed;
  if (outcome.referencedTrades?.length) body.referencedTrades = outcome.referencedTrades;
  return { status: 200, body };
}

/**
 * Non-streaming chat turn (JSON). Backward compatible with existing mobile & web callers.
 * The question is saved before the daily limit is counted so parallel requests cannot slip under the cap.
 */
export async function answerChat({ message, language, threadDebrief = null, accountName = null }, deps) {
  const text = String(message || '').trim();
  if (!text) return { status: 400, body: { error: 'message_required' } };
  if (text.length > COACH_MAX_MESSAGE_CHARS) return { status: 400, body: { error: 'message_too_long' } };

  const history = await deps.loadThread(CHAT_HISTORY);
  const messageId = await deps.saveUserMessage(text);
  let kept = false;
  try {
    const result = await finishTurn({ text, language, threadDebrief, accountName, history, onEvent: null }, deps);
    kept = result.status === 200;
    return result;
  } finally {
    if (!kept) await discardMessage(deps, messageId);
  }
}

/**
 * Streaming chat turn. Emits SSE events via `onEvent(eventName, payload)` and returns the final HTTP-style result.
 */
export async function streamChat({ message, language, threadDebrief = null, accountName = null, onEvent }, deps) {
  const text = String(message || '').trim();
  if (!text) return { status: 400, body: { error: 'message_required' } };
  if (text.length > COACH_MAX_MESSAGE_CHARS) return { status: 400, body: { error: 'message_too_long' } };

  const history = await deps.loadThread(CHAT_HISTORY);
  const messageId = await deps.saveUserMessage(text);
  let kept = false;
  try {
    const result = await finishTurn({ text, language, threadDebrief, accountName, history, onEvent }, deps);
    kept = result.status === 200;
    return result;
  } finally {
    if (!kept) await discardMessage(deps, messageId);
  }
}
