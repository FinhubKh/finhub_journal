import { describe, expect, it } from 'vitest';
import { buildPerformanceSummary } from './stats.js';
import { buildChatPrompt, buildDebriefPrompt, NOTE_CHARS, toPromptTrades } from './prompts.js';

function trade(i, over = {}) {
  return {
    id: `uuid-${i}`,
    date: '2026-12-10',
    open_time: `2026-12-10T${String(10 + (i % 10)).padStart(2, '0')}:00:00Z`,
    close_time: `2026-12-10T${String(10 + (i % 10)).padStart(2, '0')}:30:00Z`,
    symbol: 'XAUUSD',
    direction: 'sell',
    session: 'NY',
    model: 'Breakout',
    result: i % 2 ? 'loss' : 'win',
    r_value: i % 2 ? -1 : 2,
    pnl_usd: i % 2 ? -50 : 100,
    notes: 'felt rushed',
    ...over,
  };
}

function dataOf(user) {
  return JSON.parse(user.slice(user.indexOf('<data>') + 6, user.indexOf('</data>')));
}

describe('toPromptTrades', () => {
  it('gives T-refs newest first, maps them to ids and cuts notes', () => {
    const trades = [trade(1), trade(2, { notes: 'x'.repeat(NOTE_CHARS + 50) })];
    const { rows, refMap, omitted } = toPromptTrades(trades, 30);
    expect(rows[0].ref).toBe('T1');
    expect(refMap.T1).toBe('uuid-2'); // 12:30 is later than 11:30
    expect(rows[0].notes.length).toBe(NOTE_CHARS + 1); // cut + ellipsis
    expect(rows[0]).not.toHaveProperty('id');
    expect(omitted).toBe(0);
  });

  it('caps the number of trades and reports how many were left out', () => {
    const trades = Array.from({ length: 35 }, (_, i) => trade(i));
    const { rows, omitted } = toPromptTrades(trades, 30);
    expect(rows).toHaveLength(30);
    expect(omitted).toBe(5);
  });
});

describe('buildDebriefPrompt', () => {
  const trades = [trade(1), trade(2)];
  const stats = buildPerformanceSummary(trades);
  const grade = { grade: 'B', score: 3, reasons: ['r1'] };

  it('includes persona, JSON shape, grade, data and language', () => {
    const p = buildDebriefPrompt({
      kind: 'daily', language: 'km', periodStart: '2026-12-10', periodEnd: '2026-12-10',
      stats, baseline: buildPerformanceSummary([]), grade, trades, previousFocus: null, notes: [],
    });
    expect(p.system).toContain('older brother');
    expect(p.system).toContain('"followed_last_focus"');
    expect(p.system).toContain('Khmer');
    expect(p.system).not.toContain('"patterns"');
    const data = dataOf(p.user);
    expect(data.grade.letter).toBe('B');
    expect(data.baseline_30d).toBeNull();
    expect(data.previous_focus).toBeNull();
    expect(data.trades).toHaveLength(2);
    expect(data.stats).not.toHaveProperty('recent_trades');
    expect(Object.keys(p.refMap)).toEqual(['T1', 'T2']);
  });

  it('asks for patterns on weekly debriefs and passes notes and previous focus', () => {
    const p = buildDebriefPrompt({
      kind: 'weekly', language: 'en', periodStart: '2026-12-07', periodEnd: '2026-12-11',
      stats, baseline: stats, grade, trades, previousFocus: 'No trades after 22:00',
      notes: [{ content: 'revenge traded', metadata: { date: '2026-12-08' } }],
    });
    expect(p.system).toContain('"patterns"');
    expect(p.system).toContain('English');
    const data = dataOf(p.user);
    expect(data.previous_focus).toBe('No trades after 22:00');
    expect(data.journal_notes).toEqual([{ date: '2026-12-08', text: 'revenge traded' }]);
    expect(data.baseline_30d.trades).toBe(2);
  });
});

describe('buildChatPrompt', () => {
  it('puts data, conversation and the question in the user prompt', () => {
    const p = buildChatPrompt({
      language: 'en',
      debriefs: [{ kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10', grade: 'C', content: { headline: 'h', trade_ids: ['uuid-1'] } }],
      stats: buildPerformanceSummary([trade(1)]),
      trades: [trade(1)],
      notes: [],
      history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }],
      question: 'why C?',
    });
    expect(p.system).toContain('never by ref');
    expect(p.user).toContain('Trader: hi\nCoach: yo');
    expect(p.user.trim().endsWith('Trader: why C?\nCoach:')).toBe(true);
    const data = dataOf(p.user);
    expect(data.debriefs[0].content).not.toHaveProperty('trade_ids');
    expect(data.trades[0]).not.toHaveProperty('ref');
  });
});
