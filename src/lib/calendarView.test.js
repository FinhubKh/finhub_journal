import { describe, expect, it } from 'vitest';
import { buildMonthWeeks, rowsToMap } from './calendarCells.js';
import {
  activeMonthsInYear,
  bestWeek,
  dayCell,
  miniMonth,
  monthSummary,
  shiftMonth,
  stepYear,
  todayString,
  yearChoices,
  yearOptions,
} from './calendarView.js';

const MARCH = [
  { date: '2026-03-02', pnl: 100, trades: 2, wins: 2 },
  { date: '2026-03-03', pnl: -40, trades: 1, wins: 0 },
  { date: '2026-03-10', pnl: 30, trades: 3, wins: 2 },
];

describe('todayString', () => {
  it('uses the local calendar date', () => {
    expect(todayString(new Date(2026, 2, 5, 1, 30))).toBe('2026-03-05');
    expect(todayString(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
});

describe('shiftMonth', () => {
  it('moves within a year', () => {
    expect(shiftMonth(2026, 3, 1)).toEqual({ year: 2026, month: 4 });
    expect(shiftMonth(2026, 3, -1)).toEqual({ year: 2026, month: 2 });
  });

  it('wraps across years', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });
});

describe('yearOptions', () => {
  it('lists next year down to 12 years back, newest first', () => {
    const years = yearOptions(2026);
    expect(years[0]).toBe(2027);
    expect(years[years.length - 1]).toBe(2014);
    expect(years).toHaveLength(14);
  });

  it('includes a selected year outside the range', () => {
    expect(yearOptions(2026, 2010)).toContain(2010);
    expect(yearOptions(2026, 2010).at(-1)).toBe(2010);
  });
});

describe('monthSummary', () => {
  it('totals PnL, trades and win rate for the month', () => {
    expect(monthSummary({ year: 2026, month: 3, days: MARCH })).toEqual({
      pnl: 90,
      trades: 6,
      actualTrades: 6,
      hasActivity: true,
      winRate: 67,
    });
  });

  it('counts manual overrides in portfolio view', () => {
    const overrideMap = { '2026-03-20': { date: '2026-03-20', pnl_usd: 50, trade_count: 1 } };
    const s = monthSummary({ year: 2026, month: 3, days: [], overrideMap, useOverrides: true });
    expect(s).toEqual({ pnl: 50, trades: 1, actualTrades: 0, hasActivity: true, winRate: null });
  });

  it('keeps real trades apart from manual-PnL counts (the share card needs real trades)', () => {
    const overrideMap = {
      '2026-03-20': { date: '2026-03-20', pnl_usd: 50, trade_count: 4 },
      '2026-03-02': { date: '2026-03-02', pnl_usd: 10, trade_count: 9 },
    };
    // 2026-03-02 has 2 real trades but its override says 9: the month counts 9 + 4, 3 are real.
    const days = [{ date: '2026-03-02', pnl: 100, trades: 2, wins: 2 }, { date: '2026-03-03', pnl: -40, trades: 1, wins: 0 }];
    const s = monthSummary({ year: 2026, month: 3, days, overrideMap, useOverrides: true });
    expect(s.trades).toBe(9 + 4 + 1);
    expect(s.actualTrades).toBe(3);
    const noOverrides = monthSummary({ year: 2026, month: 3, days, overrideMap, useOverrides: false });
    expect(noOverrides.actualTrades).toBe(3);
  });

  it('has no real trades in a month that only has overrides', () => {
    const overrideMap = { '2026-03-20': { date: '2026-03-20', pnl_usd: 50 } };
    const s = monthSummary({ year: 2026, month: 3, days: [], overrideMap, useOverrides: true });
    expect(s.hasActivity).toBe(true);
    expect(s.actualTrades).toBe(0);
  });

  it('ignores overrides when not in portfolio view', () => {
    const overrideMap = { '2026-03-20': { date: '2026-03-20', pnl_usd: 50 } };
    expect(monthSummary({ year: 2026, month: 3, days: [], overrideMap, useOverrides: false }).hasActivity).toBe(false);
  });

  it('marks an empty month', () => {
    expect(monthSummary({ year: 2026, month: 4, days: [] })).toEqual({
      pnl: 0,
      trades: 0,
      actualTrades: 0,
      hasActivity: false,
      winRate: null,
    });
  });
});

describe('bestWeek', () => {
  it('picks the active week with the highest PnL', () => {
    const weeks = buildMonthWeeks(2026, 3, rowsToMap(MARCH), {}, false);
    expect(bestWeek(weeks).index).toBe(2);
  });

  it('never picks an inactive week, even with equal PnL', () => {
    const days = [{ date: '2026-03-10', pnl: 0, trades: 1, wins: 0 }];
    const weeks = buildMonthWeeks(2026, 3, rowsToMap(days), {}, false);
    expect(bestWeek(weeks).index).toBe(3);
  });

  it('returns null when nothing is active', () => {
    expect(bestWeek(buildMonthWeeks(2026, 4, {}, {}, false))).toBeNull();
  });
});

describe('dayCell', () => {
  const dayMap = rowsToMap(MARCH);

  it('describes a traded day', () => {
    expect(dayCell('2026-03-02', { dayMap, today: '2026-03-02' })).toEqual({
      ds: '2026-03-02',
      day: 2,
      row: MARCH[0],
      override: null,
      pnl: 100,
      trades: 2,
      active: true,
      tone: 'win',
      manual: false,
      weekend: false,
      isToday: true,
    });
  });

  it('describes a quiet weekend day', () => {
    expect(dayCell('2026-03-07', { dayMap, today: '2026-03-02' })).toMatchObject({
      day: 7,
      active: false,
      tone: 'none',
      weekend: true,
      isToday: false,
    });
  });

  it('applies a manual override only in portfolio view', () => {
    const overrideMap = { '2026-03-03': { date: '2026-03-03', pnl_usd: 25, trade_count: 4 } };
    expect(dayCell('2026-03-03', { dayMap, overrideMap, useOverrides: true })).toMatchObject({
      pnl: 25,
      trades: 4,
      tone: 'win',
      manual: true,
    });
    expect(dayCell('2026-03-03', { dayMap, overrideMap, useOverrides: false })).toMatchObject({
      pnl: -40,
      manual: false,
      override: null,
    });
  });
});

describe('miniMonth', () => {
  it('builds Monday-first weekday cells (no Sat/Sun)', () => {
    const { leading, cells } = miniMonth({ year: 2026, month: 3, days: MARCH, today: '2026-03-10' });
    expect(leading).toBe(0); // 1 Mar 2026 is a Sunday → first weekday is Mon 2
    expect(cells[0]).toMatchObject({ ds: '2026-03-02', tone: 'win' });
    expect(cells[1]).toMatchObject({ ds: '2026-03-03', tone: 'loss' });
    expect(cells.every((c) => !c.weekend)).toBe(true);
    expect(cells.find((c) => c.ds === '2026-03-10')?.isToday).toBe(true);
  });

  it('handles a month starting on Thursday', () => {
    expect(miniMonth({ year: 2025, month: 5, days: [] }).leading).toBe(3);
  });
});

describe('yearChoices', () => {
  it('lists the given years plus the selected one, newest first', () => {
    expect(yearChoices([2022, 2024], 2023)).toEqual([2024, 2023, 2022]);
    expect(yearChoices([2024], 2024)).toEqual([2024]);
    expect(yearChoices(undefined, 2024)).toEqual([2024]);
  });
});

describe('stepYear', () => {
  it('moves one year without a list', () => {
    expect(stepYear(2024, 1)).toBe(2025);
    expect(stepYear(2024, -1)).toBe(2023);
  });

  it('steps through a list of years and stops at either end', () => {
    expect(stepYear(2024, -1, [2021, 2024])).toBe(2021);
    expect(stepYear(2024, 1, [2021, 2024])).toBeNull();
    expect(stepYear(2021, -1, [2021, 2024])).toBeNull();
  });

  it('has nowhere to go with an empty list', () => {
    expect(stepYear(2024, 1, [])).toBeNull();
  });

  it('steps from a year that is not in the list to its neighbours', () => {
    expect(stepYear(2023, 1, [2021, 2024])).toBe(2024);
    expect(stepYear(2023, -1, [2021, 2024])).toBe(2021);
  });
});

describe('activeMonthsInYear', () => {
  it('returns only months that have trades', () => {
    const yearDays = {
      1: [],
      3: MARCH,
      7: [{ date: '2026-07-15', pnl: 0, trades: 0, wins: 0 }],
      11: [{ date: '2026-11-04', pnl: -15, trades: 1, wins: 0 }],
    };
    expect(activeMonthsInYear({ year: 2026, yearDays })).toEqual([3, 11]);
  });

  it('includes months with manual daily PnL overrides only in portfolio view', () => {
    const overrideMap = { '2026-05-12': { date: '2026-05-12', pnl_usd: 80 } };
    expect(activeMonthsInYear({ year: 2026, yearDays: { 3: MARCH }, overrideMap, useOverrides: false })).toEqual([3]);
    expect(activeMonthsInYear({ year: 2026, yearDays: { 3: MARCH }, overrideMap, useOverrides: true })).toEqual([3, 5]);
  });

  it('returns an empty list when no months have trades', () => {
    expect(activeMonthsInYear({ year: 2026, yearDays: {} })).toEqual([]);
  });
});
