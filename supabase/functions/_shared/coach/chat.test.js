import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerChat, COACH_DAILY_MESSAGE_LIMIT, deriveThreadTitle, streamChat } from './chat.js';

const TRADES = [
  { id: 't1', date: '2026-12-10', symbol: 'XAUUSD', result: 'loss', r_value: -1, pnl_usd: -50 },
  { id: 't2', date: '2026-12-09', symbol: 'EURUSD', result: 'win', r_value: 1, pnl_usd: 40 },
];

function deps(over = {}) {
  return {
    today: '2026-12-11',
    timeZone: 'UTC',
    countUserMessagesToday: vi.fn(async () => 1), // counts the message just saved
    loadThread: vi.fn(async () => [{ role: 'user', content: 'earlier' }]),
    loadLatestDebriefs: vi.fn(async () => [{ kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10', grade: 'C', content: { headline: 'h' } }]),
    loadTrades: vi.fn(async (from, to) => TRADES.filter((t) => t.date >= from && t.date <= to)),
    loadSymbols: vi.fn(async () => ['XAUUSD', 'EURUSD']),
    searchNotes: vi.fn(async () => []),
    saveUserMessage: vi.fn(async () => 'm1'),
    deleteMessage: vi.fn(async () => {}),
    saveAssistantMessage: vi.fn(async () => {}),
    llm: vi.fn(async () => ({ status: 200, content: 'Bro, look at the late gold loss.', usage: {} })),
    ...over,
  };
}

const order = (fn) => fn.mock.invocationCallOrder[0];

let warnLog;
beforeEach(() => {
  warnLog = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  warnLog.mockRestore();
});

describe('answerChat', () => {
  it('rejects empty and over-long messages without touching the thread', async () => {
    const d = deps();
    expect((await answerChat({ message: '  ', language: 'en' }, d)).status).toBe(400);
    const long = await answerChat({ message: 'x'.repeat(2001), language: 'en' }, d);
    expect(long.body.error).toBe('message_too_long');
    expect(d.loadThread).not.toHaveBeenCalled();
    expect(d.saveUserMessage).not.toHaveBeenCalled();
  });

  it('allows the 40th message of the day', async () => {
    const d = deps({ countUserMessagesToday: vi.fn(async () => COACH_DAILY_MESSAGE_LIMIT) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r.status).toBe(200);
    expect(d.deleteMessage).not.toHaveBeenCalled();
  });

  it('refuses the 41st: deletes the message it just saved and does not call the model', async () => {
    const d = deps({ countUserMessagesToday: vi.fn(async () => COACH_DAILY_MESSAGE_LIMIT + 1) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r).toEqual({ status: 429, body: { error: 'coach_daily_limit' } });
    expect(d.deleteMessage).toHaveBeenCalledWith('m1');
    expect(d.llm).not.toHaveBeenCalled();
    expect(d.saveAssistantMessage).not.toHaveBeenCalled();
  });

  it('answers: loads history, saves the question, counts, asks the model, then saves the reply', async () => {
    const d = deps();
    const r = await answerChat({ message: 'what about gold yesterday', language: 'en' }, d);
    expect(r).toEqual({ status: 200, body: { reply: 'Bro, look at the late gold loss.' } });
    expect(d.loadTrades).toHaveBeenCalledWith('2026-12-10', '2026-12-10');
    expect(d.saveUserMessage).toHaveBeenCalledWith('what about gold yesterday');
    expect(d.saveAssistantMessage).toHaveBeenCalledWith('Bro, look at the late gold loss.');
    expect(d.deleteMessage).not.toHaveBeenCalled();
    expect(order(d.loadThread)).toBeLessThan(order(d.saveUserMessage));
    expect(order(d.saveUserMessage)).toBeLessThan(order(d.countUserMessagesToday));
    expect(order(d.countUserMessagesToday)).toBeLessThan(order(d.llm));
    expect(order(d.llm)).toBeLessThan(order(d.saveAssistantMessage));
    const user = d.llm.mock.calls[0][0].user;
    expect(user).toContain('Trader: earlier');
    const data = JSON.parse(user.slice(user.indexOf('<data>') + 6, user.indexOf('</data>')));
    expect(data.trades.map((t) => t.symbol)).toEqual(['XAUUSD']); // filtered to the named symbol and day
  });

  it('does not put the current question in the history as well', async () => {
    const stored = [{ role: 'user', content: 'earlier' }];
    const d = deps({
      loadThread: vi.fn(async () => stored.map((m) => ({ ...m }))),
      saveUserMessage: vi.fn(async (content) => {
        stored.push({ role: 'user', content });
        return 'm2';
      }),
    });
    await answerChat({ message: 'unique question about risk', language: 'en' }, d);
    const user = d.llm.mock.calls[0][0].user;
    expect(user.split('unique question about risk')).toHaveLength(2); // exactly once
    expect(user).toContain('Trader: earlier');
  });

  it("uses the thread's debrief and its period when the question names nothing", async () => {
    const d = deps();
    const threadDebrief = { kind: 'daily', period_start: '2026-12-09', period_end: '2026-12-09', grade: 'B', content: { headline: 'x' } };
    await answerChat({ message: 'why this grade?', language: 'en', threadDebrief }, d);
    expect(d.loadLatestDebriefs).not.toHaveBeenCalled();
    expect(d.loadTrades).toHaveBeenCalledWith('2026-12-09', '2026-12-09');
  });

  it('returns coach_offline, deletes the question and saves no reply when the model fails', async () => {
    const d = deps({ llm: vi.fn(async () => ({ status: 504, body: { error: 'slow' } })) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r).toEqual({ status: 503, body: { error: 'coach_offline' } });
    expect(d.deleteMessage).toHaveBeenCalledWith('m1');
    expect(d.saveAssistantMessage).not.toHaveBeenCalled();
  });

  it('treats an empty model reply as offline too', async () => {
    const d = deps({ llm: vi.fn(async () => ({ status: 200, content: '  ', usage: {} })) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r).toEqual({ status: 503, body: { error: 'coach_offline' } });
    expect(d.deleteMessage).toHaveBeenCalledWith('m1');
  });

  it('deletes the saved question and rethrows when something throws after it was saved', async () => {
    const d = deps({ loadTrades: vi.fn(async () => { throw new Error('db down'); }) });
    await expect(answerChat({ message: 'hi', language: 'en' }, d)).rejects.toThrow('db down');
    expect(d.deleteMessage).toHaveBeenCalledWith('m1');
    expect(d.llm).not.toHaveBeenCalled();
  });

  it('does not save anything when the history cannot be loaded', async () => {
    const d = deps({ loadThread: vi.fn(async () => { throw new Error('db down'); }) });
    await expect(answerChat({ message: 'hi', language: 'en' }, d)).rejects.toThrow('db down');
    expect(d.saveUserMessage).not.toHaveBeenCalled();
    expect(d.deleteMessage).not.toHaveBeenCalled();
  });

  it('asks for 1200 tokens in English and 2400 in Khmer', async () => {
    const en = deps();
    await answerChat({ message: 'hi', language: 'en' }, en);
    expect(en.llm.mock.calls[0][0].maxTokens).toBe(1200);
    const km = deps();
    await answerChat({ message: 'hi', language: 'km' }, km);
    expect(km.llm.mock.calls[0][0].maxTokens).toBe(2400);
    const unset = deps();
    await answerChat({ message: 'hi' }, unset);
    expect(unset.llm.mock.calls[0][0].maxTokens).toBe(1200);
  });

  it('logs a reply cut off at the token limit, and still saves and returns it', async () => {
    const d = deps({ llm: vi.fn(async () => ({ status: 200, content: 'Half an answer', usage: { completion_tokens: 600 }, finish_reason: 'length' })) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r).toEqual({ status: 200, body: { reply: 'Half an answer' } });
    expect(d.saveAssistantMessage).toHaveBeenCalledWith('Half an answer');
    expect(warnLog).toHaveBeenCalledTimes(1);
    expect(warnLog).toHaveBeenCalledWith('coach: reply cut off', { route: 'chat', completion_tokens: 600 });
  });

  it('does not log a finished reply', async () => {
    await answerChat({ message: 'hi', language: 'en' }, deps({ llm: vi.fn(async () => ({ status: 200, content: 'Done.', usage: {}, finish_reason: 'stop' })) }));
    await answerChat({ message: 'hi', language: 'en' }, deps());
    expect(warnLog).not.toHaveBeenCalled();
  });

  it('includes live today_stats, pre_session_today, and prop_readiness_30d in the chat context', async () => {
    const todayTrades = [
      ...TRADES,
      { id: 't3', date: '2026-12-11', symbol: 'XAUUSD', direction: 'sell', result: 'win', r_value: 2, pnl_usd: 120, open_time: '2026-12-11T08:00:00Z', close_time: '2026-12-11T08:30:00Z' },
    ];
    const d = deps({
      loadTrades: vi.fn(async (from, to) => todayTrades.filter((t) => t.date >= from && t.date <= to)),
    });
    await answerChat({ message: 'Check today', language: 'en' }, d);
    const user = d.llm.mock.calls[0][0].user;
    const data = JSON.parse(user.slice(user.indexOf('<data>') + 6, user.indexOf('</data>')));
    expect(data.today_stats.overview).toMatchObject({ trades: 1, net_pnl: 120, wins: 1 });
    expect(data.pre_session_today.date).toBe('2026-12-11');
    expect(data.prop_readiness_30d.checks).toHaveLength(4);
  });

  it('streamChat executes Gemini tool calls and streams events with referenced trades', async () => {
    const llm = vi.fn();
    llm.supportsTools = true;
    llm.withTools = vi.fn()
      .mockResolvedValueOnce({
        status: 200,
        content: '',
        toolCalls: [{ name: 'query_trades', args: { range: '30d', symbol: 'XAUUSD' } }],
        parts: [{ functionCall: { name: 'query_trades', args: { range: '30d', symbol: 'XAUUSD' } } }],
      })
      .mockResolvedValueOnce({
        status: 200,
        content: 'Your XAUUSD loss was -$50.00.',
        toolCalls: [],
        parts: [{ text: 'Your XAUUSD loss was -$50.00.' }],
      });
    const events = [];
    const d = deps({ llm });
    const res = await streamChat(
      { message: 'Check my gold loss', language: 'en', onEvent: (name, data) => events.push({ name, data }) },
      d,
    );
    expect(res.status).toBe(200);
    expect(res.body.reply).toBe('Your XAUUSD loss was -$50.00.');
    expect(res.body.referencedTrades.map((t) => t.id)).toEqual(['t1']);
    expect(events.some((e) => e.name === 'tool' && e.data.name === 'query_trades' && e.data.state === 'done')).toBe(true);
    expect(events.some((e) => e.name === 'trades')).toBe(true);
    expect(events.some((e) => e.name === 'delta' && e.data.text.includes('-$50.00'))).toBe(true);
    expect(deriveThreadTitle('   Check   my   gold   leaks  ')).toBe('Check my gold leaks');
  });

  it('immediately refuses obvious off-topic questions without calling the LLM', async () => {
    const d = deps();
    const res = await answerChat({ message: 'who is elon musk?', language: 'en' }, d);
    expect(res.status).toBe(200);
    expect(res.body.reply).toContain('FinHubKH');
    expect(res.body.reply.toLowerCase()).not.toContain('tesla');
    expect(d.llm).not.toHaveBeenCalled();
    expect(d.loadTrades).not.toHaveBeenCalled();
    expect(d.saveAssistantMessage).toHaveBeenCalledWith(res.body.reply);
  });
});
