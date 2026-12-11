/** One coach chat turn (spec: "Chat"). */
import { addDaysIso } from './dates.js';
import { buildChatPrompt } from './prompts.js';
import { parseQuestion } from './question.js';
import { buildPerformanceSummary } from './stats.js';
import { stripFences } from './validate.js';

export const COACH_DAILY_MESSAGE_LIMIT = 40;
export const COACH_MAX_MESSAGE_CHARS = 1000;
export const CHAT_HISTORY = 10;
export const CHAT_NOTES = 6;

export async function answerChat({ message, language, threadDebrief = null }, deps) {
  const text = String(message || '').trim();
  if (!text) return { status: 400, body: { error: 'message_required' } };
  if (text.length > COACH_MAX_MESSAGE_CHARS) return { status: 400, body: { error: 'message_too_long' } };
  if ((await deps.countUserMessagesToday()) >= COACH_DAILY_MESSAGE_LIMIT) {
    return { status: 429, body: { error: 'coach_daily_limit' } };
  }

  const [history, debriefs, symbols, recent] = await Promise.all([
    deps.loadThread(CHAT_HISTORY),
    threadDebrief ? Promise.resolve([threadDebrief]) : deps.loadLatestDebriefs(),
    deps.loadSymbols(),
    deps.loadTrades(addDaysIso(deps.today, -30), deps.today),
  ]);
  const stats = buildPerformanceSummary(recent);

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
  });
  const reply = await deps.llm({ system: prompt.system, user: prompt.user, temperature: 0.5, maxTokens: 600 });
  const answer = reply.status === 200 ? stripFences(reply.content) : '';
  if (!answer) return { status: 503, body: { error: 'coach_offline' } };

  await deps.saveMessages([
    { role: 'user', content: text },
    { role: 'assistant', content: answer },
  ]);
  return { status: 200, body: { reply: answer } };
}
