import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failureUpdate, generateDebrief } from './debrief.js';

const NOW = new Date('2026-12-11T00:00:00Z');

function row(over = {}) {
  return {
    id: 'd1', user_id: 'u1', account_id: 'a1', kind: 'daily',
    period_start: '2026-12-10', period_end: '2026-12-10',
    status: 'running', attempts: 1, regenerations: 0, content: null, seen_at: null,
    ...over,
  };
}

const TRADES = [
  { id: 'uuid-1', date: '2026-12-10', close_time: '2026-12-10T21:40:00Z', symbol: 'XAUUSD', result: 'loss', r_value: -1, pnl_usd: -50 },
  { id: 'uuid-2', date: '2026-12-10', close_time: '2026-12-10T14:00:00Z', symbol: 'XAUUSD', result: 'win', r_value: 2, pnl_usd: 100 },
];

function goodReply(over = {}) {
  return JSON.stringify({
    headline: 'Late gold trade cost you',
    explanation: 'Positive day, one late loss.',
    went_well: ['London win'],
    main_mistake: 'The 21:40 XAUUSD loss came after your cut-off',
    followed_last_focus: 'n/a',
    focus_next: 'No trades after 21:00',
    trade_refs: ['T1'],
    ...over,
  });
}

function deps(over = {}) {
  return {
    loadTrades: vi.fn(async (from) => (from === '2026-12-10' ? TRADES : [])),
    loadPreviousFocus: vi.fn(async () => null),
    searchNotes: vi.fn(async () => []),
    llm: vi.fn(async () => ({ status: 200, content: goodReply(), usage: { prompt_tokens: 100, completion_tokens: 40 } })),
    language: 'en',
    model: 'test-model',
    timeZone: 'UTC',
    ...over,
  };
}

let errorLog;
let warnLog;
beforeEach(() => {
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  warnLog = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  errorLog.mockRestore();
  warnLog.mockRestore();
});

describe('generateDebrief', () => {
  it('writes a ready debrief with grade, ids, stats and token counts', async () => {
    const d = deps();
    const u = await generateDebrief(row(), d, NOW);
    expect(u.status).toBe('ready');
    expect(u.content.trade_ids).toEqual(['uuid-1']); // T1 = newest = 21:40
    expect(u.grade).toMatch(/^[ABCD]$/);
    expect(u.trade_count).toBe(2);
    expect(u.model).toBe('test-model');
    expect(u.prompt_tokens).toBe(100);
    expect(u.completion_tokens).toBe(40);
    expect(u.error).toBeNull();
    expect(u.stats_snapshot.period.overview.trades).toBe(2);
    expect(d.loadTrades).toHaveBeenCalledWith('2026-11-10', '2026-12-09'); // 30-day baseline
    expect(d.searchNotes).not.toHaveBeenCalled(); // daily
  });

  it('leaves updated_at to the database, whichever way the attempt ends', async () => {
    // The worker's clock must not stamp rows: the database trigger does, so the Retry gate and the web app agree on it.
    const ready = await generateDebrief(row(), deps(), NOW);
    const noTrades = await generateDebrief(row(), deps({ loadTrades: vi.fn(async () => []) }), NOW);
    const thrown = await generateDebrief(row(), deps({ loadTrades: vi.fn(async () => { throw new Error('db down'); }) }), NOW);
    const aiDown = await generateDebrief(row(), deps({ llm: vi.fn(async () => ({ status: 503, content: null })) }), NOW);
    expect([ready.status, noTrades.status, thrown.status, aiDown.status]).toEqual(['ready', 'failed', 'pending', 'pending']);
    for (const update of [ready, noTrades, thrown, aiDown]) expect(update).not.toHaveProperty('updated_at');
  });

  it('retries once with the errors when the first reply is invalid', async () => {
    const llm = vi.fn()
      .mockResolvedValueOnce({ status: 200, content: goodReply({ trade_refs: ['T7'] }), usage: { prompt_tokens: 100, completion_tokens: 40 } })
      .mockResolvedValueOnce({ status: 200, content: goodReply(), usage: { prompt_tokens: 120, completion_tokens: 40 } });
    const u = await generateDebrief(row(), deps({ llm }), NOW);
    expect(u.status).toBe('ready');
    expect(llm).toHaveBeenCalledTimes(2);
    expect(llm.mock.calls[1][0].user).toContain('unknown trade refs: T7');
    expect(u.prompt_tokens).toBe(220);
  });

  it('counts two invalid replies as a failed attempt with backoff', async () => {
    const llm = vi.fn(async () => ({ status: 200, content: 'not json', usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    const u = await generateDebrief(row(), deps({ llm }), NOW);
    expect(u.status).toBe('pending');
    expect(u.next_attempt_at).toBe('2026-12-11T00:05:00.000Z');
    expect(u.error).toBe('invalid_reply');
    expect(errorLog).toHaveBeenCalledTimes(1); // the details go to the log, not the row
    expect(JSON.stringify(errorLog.mock.calls[0])).toContain('reply is not a JSON object');
  });

  it('counts an AI error as a failed attempt', async () => {
    const llm = vi.fn(async () => ({ status: 502, body: { error: 'Rate limited' } }));
    const u = await generateDebrief(row({ attempts: 2 }), deps({ llm }), NOW);
    expect(u.status).toBe('pending');
    expect(u.next_attempt_at).toBe('2026-12-11T00:30:00.000Z');
    expect(u.error).toBe('ai_unavailable');
    expect(JSON.stringify(errorLog.mock.calls[0])).toContain('Rate limited');
  });

  it('counts a failing correction call as a failed attempt', async () => {
    const llm = vi.fn()
      .mockResolvedValueOnce({ status: 200, content: goodReply({ trade_refs: ['T7'] }), usage: {} })
      .mockResolvedValueOnce({ status: 502, body: { error: 'Rate limited' } });
    const u = await generateDebrief(row(), deps({ llm }), NOW);
    expect(llm).toHaveBeenCalledTimes(2);
    expect(u.status).toBe('pending');
    expect(u.error).toBe('ai_unavailable');
    expect(u.next_attempt_at).toBe('2026-12-11T00:05:00.000Z');
  });

  it('keeps the old text when a rewrite fails on its last attempt', async () => {
    const llm = vi.fn(async () => ({ status: 502, body: { error: 'down' } }));
    const u = await generateDebrief(row({ attempts: 3, content: { headline: 'old' }, regenerations: 0, status: 'running' }), deps({ llm }), NOW);
    expect(u.status).toBe('ready');
    expect(u).not.toHaveProperty('content');
    expect(u.regenerations).toBe(1);
    expect(u.error).toBe('ai_unavailable');
  });

  it('fails a retried debrief that is past the third attempt', async () => {
    const llm = vi.fn(async () => ({ status: 502, body: { error: 'down' } }));
    const u = await generateDebrief(row({ attempts: 4 }), deps({ llm }), NOW);
    expect(u.status).toBe('failed');
    expect(u.error).toBe('ai_unavailable');
    expect(u).not.toHaveProperty('next_attempt_at');
  });

  it('uses the previous focus and searches notes for weekly debriefs', async () => {
    const weekly = row({ kind: 'weekly', period_start: '2026-12-07', period_end: '2026-12-11' });
    const reply = goodReply({ followed_last_focus: 'no', patterns: ['p1', 'p2'], week_vs_baseline: 'Worse' });
    const d = deps({
      loadTrades: vi.fn(async (from) => (from === '2026-12-07' ? TRADES : [])),
      loadPreviousFocus: vi.fn(async () => 'Stop after two losses'),
      searchNotes: vi.fn(async () => [{ content: 'tilted', metadata: { date: '2026-12-09' } }]),
      llm: vi.fn(async () => ({ status: 200, content: reply, usage: {} })),
    });
    const u = await generateDebrief(weekly, d, NOW);
    expect(u.status).toBe('ready');
    expect(u.content.patterns).toEqual(['p1', 'p2']);
    expect(d.searchNotes).toHaveBeenCalledTimes(1);
    expect(d.llm.mock.calls[0][0].user).toContain('Stop after two losses');
  });

  it('on a rewrite: counts the regeneration and marks it unread again', async () => {
    const u = await generateDebrief(row({ content: { headline: 'old' }, seen_at: '2026-12-11T00:00:00Z', regenerations: 1 }), deps(), NOW);
    expect(u.regenerations).toBe(2);
    expect(u.seen_at).toBeNull();
  });

  it('fails without calling the model when the period has no trades any more', async () => {
    const d = deps({ loadTrades: vi.fn(async () => []) });
    const u = await generateDebrief(row(), d, NOW);
    expect(u.status).toBe('failed');
    expect(u.error).toBe('no_trades');
    expect(d.llm).not.toHaveBeenCalled();
  });

  it('clears the old text when a rewrite finds the trades gone (content, grade, snapshot and count; trade ids live inside content)', async () => {
    const old = row({ status: 'running', content: { headline: 'old', trade_ids: ['uuid-1'] }, grade: 'B', regenerations: 1, trade_count: 2, stats_snapshot: { period: {} } });
    const u = await generateDebrief(old, deps({ loadTrades: vi.fn(async () => []) }), NOW);
    expect(u).toMatchObject({ status: 'failed', error: 'no_trades', claimed_at: null, content: null, grade: null, stats_snapshot: null, trade_count: 0 });
    expect(u).not.toHaveProperty('trade_ids'); // there is no such column
    expect(u).not.toHaveProperty('updated_at');
  });

  it('also sends the cleared columns for a first write that finds no trades', async () => {
    const u = await generateDebrief(row(), deps({ loadTrades: vi.fn(async () => []) }), NOW);
    expect(u).toMatchObject({ status: 'failed', error: 'no_trades', content: null, grade: null });
  });

  describe('token budget', () => {
    const weekly = () => row({ kind: 'weekly', period_start: '2026-12-07', period_end: '2026-12-11' });
    const weeklyDeps = (over = {}) => deps({
      loadTrades: vi.fn(async (from) => (from === '2026-12-07' ? TRADES : [])),
      llm: vi.fn(async () => ({
        status: 200,
        content: goodReply({ patterns: ['p1', 'p2'], week_vs_baseline: 'Same as usual' }),
        usage: {},
      })),
      ...over,
    });
    const asked = (d) => d.llm.mock.calls.map(([opts]) => opts.maxTokens);

    it('asks for 900 tokens for a daily and 1400 for a weekly in English', async () => {
      const daily = deps();
      await generateDebrief(row(), daily, NOW);
      expect(asked(daily)).toEqual([900]);
      const wk = weeklyDeps();
      await generateDebrief(weekly(), wk, NOW);
      expect(asked(wk)).toEqual([1400]);
    });

    it('doubles both for Khmer, which needs far more tokens', async () => {
      const daily = deps({ language: 'km' });
      await generateDebrief(row(), daily, NOW);
      expect(asked(daily)).toEqual([1800]);
      const wk = weeklyDeps({ language: 'km' });
      await generateDebrief(weekly(), wk, NOW);
      expect(asked(wk)).toEqual([2800]);
    });

    it('uses the same budget for the correction call', async () => {
      const llm = vi.fn()
        .mockResolvedValueOnce({ status: 200, content: 'not json', usage: {} })
        .mockResolvedValueOnce({ status: 200, content: goodReply(), usage: {} });
      await generateDebrief(row(), deps({ language: 'km', llm }), NOW);
      expect(llm.mock.calls.map(([opts]) => opts.maxTokens)).toEqual([1800, 1800]);
    });
  });

  describe('a reply cut off at the token limit', () => {
    const cut = (over = {}) => ({ status: 200, content: 'not json', usage: { completion_tokens: 900 }, finish_reason: 'length', ...over });

    it('is logged as coach: reply cut off, with the kind and the tokens used, and the debrief still goes on', async () => {
      const llm = vi.fn()
        .mockResolvedValueOnce(cut())
        .mockResolvedValueOnce({ status: 200, content: goodReply(), usage: { completion_tokens: 80 }, finish_reason: 'stop' });
      const u = await generateDebrief(row(), deps({ llm }), NOW);
      expect(u.status).toBe('ready'); // the correction call rescued it
      expect(warnLog).toHaveBeenCalledTimes(1);
      expect(warnLog).toHaveBeenCalledWith('coach: reply cut off', { kind: 'daily', debrief: 'd1', completion_tokens: 900 });
    });

    it('is logged for each call that was cut off, the correction call included', async () => {
      const llm = vi.fn(async () => cut());
      const u = await generateDebrief(row({ kind: 'weekly', period_start: '2026-12-07', period_end: '2026-12-11' }), deps({
        llm,
        loadTrades: vi.fn(async (from) => (from === '2026-12-07' ? TRADES : [])),
      }), NOW);
      expect(u.error).toBe('invalid_reply');
      expect(warnLog).toHaveBeenCalledTimes(2);
      expect(warnLog.mock.calls[1]).toEqual(['coach: reply cut off', { kind: 'weekly', debrief: 'd1', completion_tokens: 900 }]);
    });

    it('is not logged for a finished reply or one without a finish_reason', async () => {
      await generateDebrief(row(), deps({ llm: vi.fn(async () => ({ status: 200, content: goodReply(), usage: {}, finish_reason: 'stop' })) }), NOW);
      await generateDebrief(row(), deps(), NOW);
      expect(warnLog).not.toHaveBeenCalled();
    });
  });

  it('turns a thrown error into a failed attempt', async () => {
    const d = deps({ loadTrades: vi.fn(async () => { throw new Error('db down'); }) });
    const u = await generateDebrief(row(), d, NOW);
    expect(u.status).toBe('pending');
    expect(u.error).toBe('internal');
    expect(JSON.stringify(errorLog.mock.calls[0])).toContain('db down');
  });
});

describe('failureUpdate', () => {
  it('fails a new debrief after the third attempt', () => {
    const u = failureUpdate(row({ attempts: 3 }), 'ai_unavailable', NOW);
    expect(u.status).toBe('failed');
    expect(u.error).toBe('ai_unavailable');
    expect(u).not.toHaveProperty('next_attempt_at');
  });

  it('puts a rewrite back to stale with backoff, and to ready (old text kept) after the third attempt', () => {
    expect(failureUpdate(row({ attempts: 1, content: { headline: 'old' } }), 'x', NOW).status).toBe('stale');
    const last = failureUpdate(row({ attempts: 3, content: { headline: 'old' }, regenerations: 0 }), 'x', NOW);
    expect(last.status).toBe('ready');
    expect(last.regenerations).toBe(1);
    expect(last).not.toHaveProperty('content');
  });

  it('leaves updated_at to the database', () => {
    for (const r of [row({ attempts: 1 }), row({ attempts: 3 }), row({ attempts: 3, content: { headline: 'old' } })]) {
      expect(failureUpdate(r, 'ai_unavailable', NOW)).not.toHaveProperty('updated_at');
    }
  });

  it('cuts long errors to 500 characters', () => {
    expect(failureUpdate(row(), 'e'.repeat(900), NOW).error).toHaveLength(500);
  });
});

describe('generateDebrief: invented-trade check', () => {
  // The trades in TRADES are 21:40 and 14:00 XAUUSD with no direction, so a direction word can never match them.
  const reply = (over) => ({ status: 200, content: goodReply(over), usage: {} });

  it('sends an invented trade back for correction', async () => {
    const llm = vi.fn()
      .mockResolvedValueOnce(reply({ main_mistake: 'The 21:40 BTCUSD short cost you' }))
      .mockResolvedValueOnce(reply());
    const u = await generateDebrief(row(), deps({ llm }), NOW);
    expect(u.status).toBe('ready');
    expect(llm).toHaveBeenCalledTimes(2);
    expect(llm.mock.calls[1][0].user).toContain('BTCUSD');
  });

  it('accepts a symbol the model saw only in the previous focus', async () => {
    const llm = vi.fn(async () => reply({ went_well: ['You stayed away from GBPJPY as planned'], followed_last_focus: 'yes' }));
    const u = await generateDebrief(row(), deps({ llm, loadPreviousFocus: vi.fn(async () => 'Skip GBPJPY this week') }), NOW);
    expect(u.status).toBe('ready');
    expect(llm).toHaveBeenCalledTimes(1);
  });
});
