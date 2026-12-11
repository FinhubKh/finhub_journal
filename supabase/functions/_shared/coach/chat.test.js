import { describe, expect, it, vi } from 'vitest';
import { answerChat, COACH_DAILY_MESSAGE_LIMIT } from './chat.js';

const TRADES = [
  { id: 't1', date: '2026-12-10', symbol: 'XAUUSD', result: 'loss', r_value: -1, pnl_usd: -50 },
  { id: 't2', date: '2026-12-09', symbol: 'EURUSD', result: 'win', r_value: 1, pnl_usd: 40 },
];

function deps(over = {}) {
  return {
    today: '2026-12-11',
    timeZone: 'UTC',
    countUserMessagesToday: vi.fn(async () => 0),
    loadThread: vi.fn(async () => [{ role: 'user', content: 'earlier' }]),
    loadLatestDebriefs: vi.fn(async () => [{ kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10', grade: 'C', content: { headline: 'h' } }]),
    loadTrades: vi.fn(async (from, to) => TRADES.filter((t) => t.date >= from && t.date <= to)),
    loadSymbols: vi.fn(async () => ['XAUUSD', 'EURUSD']),
    searchNotes: vi.fn(async () => []),
    saveMessages: vi.fn(async () => {}),
    llm: vi.fn(async () => ({ status: 200, content: 'Bro, look at the late gold loss.', usage: {} })),
    ...over,
  };
}

describe('answerChat', () => {
  it('rejects empty and over-long messages', async () => {
    expect((await answerChat({ message: '  ', language: 'en' }, deps())).status).toBe(400);
    const long = await answerChat({ message: 'x'.repeat(1001), language: 'en' }, deps());
    expect(long.body.error).toBe('message_too_long');
  });

  it('stops at the daily limit without calling the model', async () => {
    const d = deps({ countUserMessagesToday: vi.fn(async () => COACH_DAILY_MESSAGE_LIMIT) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r).toEqual({ status: 429, body: { error: 'coach_daily_limit' } });
    expect(d.llm).not.toHaveBeenCalled();
  });

  it('answers, saves both messages and loads the trades the question names', async () => {
    const d = deps();
    const r = await answerChat({ message: 'what about gold yesterday', language: 'en' }, d);
    expect(r).toEqual({ status: 200, body: { reply: 'Bro, look at the late gold loss.' } });
    expect(d.loadTrades).toHaveBeenCalledWith('2026-12-10', '2026-12-10');
    expect(d.saveMessages).toHaveBeenCalledWith([
      { role: 'user', content: 'what about gold yesterday' },
      { role: 'assistant', content: 'Bro, look at the late gold loss.' },
    ]);
    const user = d.llm.mock.calls[0][0].user;
    expect(user).toContain('Trader: earlier');
    const data = JSON.parse(user.slice(user.indexOf('<data>') + 6, user.indexOf('</data>')));
    expect(data.trades.map((t) => t.symbol)).toEqual(['XAUUSD']); // filtered to the named symbol and day
  });

  it("uses the thread's debrief and its period when the question names nothing", async () => {
    const d = deps();
    const threadDebrief = { kind: 'daily', period_start: '2026-12-09', period_end: '2026-12-09', grade: 'B', content: { headline: 'x' } };
    await answerChat({ message: 'why this grade?', language: 'en', threadDebrief }, d);
    expect(d.loadLatestDebriefs).not.toHaveBeenCalled();
    expect(d.loadTrades).toHaveBeenCalledWith('2026-12-09', '2026-12-09');
  });

  it('returns coach_offline and saves nothing when the model fails', async () => {
    const d = deps({ llm: vi.fn(async () => ({ status: 504, body: { error: 'slow' } })) });
    const r = await answerChat({ message: 'hi', language: 'en' }, d);
    expect(r).toEqual({ status: 503, body: { error: 'coach_offline' } });
    expect(d.saveMessages).not.toHaveBeenCalled();
  });
});
