import { describe, expect, it } from 'vitest';
import { computeHighlights } from './highlights.js';

const DAILY = [
  { date: '2026-03-02', pnl: 100 }, // Monday
  { date: '2026-03-03', pnl: -40 }, // Tuesday
  { date: '2026-03-09', pnl: 60 }, // Monday
  { date: '2025-12-31', pnl: 500 }, // Wednesday
];
const SESSIONS = [
  { name: 'london', pnl: 50 },
  { name: 'ny', pnl: 80 },
  { name: 'asian', pnl: -10 },
];

describe('computeHighlights', () => {
  it('finds the most profitable weekday, session, year and month', () => {
    expect(computeHighlights({ daily: DAILY, sessions: SESSIONS })).toEqual({
      bestDay: 'Wednesday',
      bestSession: 'New York',
      bestYear: '2025',
      bestMonth: 'Dec 2025',
    });
  });

  it('labels ny as New York', () => {
    expect(computeHighlights({
      sessions: [{ name: 'london', pnl: 10 }, { name: 'ny', pnl: 40 }],
    }).bestSession).toBe('New York');
  });

  it('sums several days that fall on the same weekday', () => {
    const daily = [
      { date: '2026-03-02', pnl: 100 },
      { date: '2026-03-09', pnl: 60 },
      { date: '2026-03-04', pnl: 150 },
    ];
    expect(computeHighlights({ daily }).bestDay).toBe('Monday');
  });

  it('returns dashes when nothing is profitable', () => {
    expect(computeHighlights({
      daily: [{ date: '2026-03-02', pnl: -5 }],
      sessions: [{ name: 'asia', pnl: -1 }],
    })).toEqual({ bestDay: '—', bestSession: '—', bestYear: '—', bestMonth: '—' });
  });

  it('handles missing input', () => {
    expect(computeHighlights()).toEqual({ bestDay: '—', bestSession: '—', bestYear: '—', bestMonth: '—' });
    expect(computeHighlights({ daily: [{ pnl: 10 }] }).bestDay).toBe('—');
  });
});
