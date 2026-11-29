import { describe, expect, it } from 'vitest';
import { rebuildTradeChain } from './calculations.js';
import { aggregateTradesByDate } from './calendarPnL.js';
import {
  CALENDAR_WEEKDAYS,
  PLAN_SHEET_ROWS,
  SHEET_STATUS_LABELS,
  calendarCells,
  logDateError,
  logResultMessage,
  monthStart,
  nextStepLine,
  selectedDayEntry,
  sheetRowView,
  tradesLoggedLabel,
} from './planSheet.js';
import { buildSpreadsheetRows } from './projection.js';

const CFG = {
  startingBalance: 100,
  targetBalance: 150,
  targetProfitPercent: 10,
  riskPercent: 5,
  riskRewardRatio: 2,
  stopLossPips: 10,
  lotSizeMethod: 'fixed_risk_pips',
  pipValuePerLot: 10,
  pointValuePerLot: 1,
};
const TRADES = rebuildTradeChain(CFG, [
  { id: 't1', result: 'win', date: '2026-11-02' },
  { id: 't2', result: 'loss', date: '2026-11-03' },
]);
const ROWS = buildSpreadsheetRows(CFG, TRADES, PLAN_SHEET_ROWS);
const DAYS = aggregateTradesByDate(TRADES);

describe('constants', () => {
  it('labels statuses and weekdays', () => {
    expect(SHEET_STATUS_LABELS).toEqual({ completed: 'Done', current: 'Next', pending: 'Pending' });
    expect(CALENDAR_WEEKDAYS).toHaveLength(7);
    expect(PLAN_SHEET_ROWS).toBe(500);
  });
});

describe('sheetRowView', () => {
  it('shows a logged win with its own date and day', () => {
    expect(sheetRowView(ROWS[0], '2026-11-03', DAYS)).toEqual({
      key: '1-t1',
      dateText: '2026-11-02',
      balanceAfter: 110,
      afterChange: 10,
      tone: 'win',
      actions: 'edit',
      dayPnl: DAYS['2026-11-02'],
    });
    expect(sheetRowView(ROWS[1], '2026-11-03', DAYS)).toMatchObject({ tone: 'loss', afterChange: -5.5, balanceAfter: 104.5 });
  });

  it('logs the next trade on the selected date', () => {
    expect(sheetRowView(ROWS[2], '2026-11-03', DAYS)).toEqual({
      key: '3-proj',
      dateText: '2026-11-03',
      balanceAfter: ROWS[2].balanceAfterWin,
      afterChange: 0,
      tone: 'current',
      actions: 'log',
      dayPnl: DAYS['2026-11-03'],
    });
    expect(sheetRowView(ROWS[2], '2026-11-20', DAYS).dayPnl).toBeNull();
  });

  it('gives pending rows no date and no day P&L', () => {
    expect(sheetRowView(ROWS[3], '2026-11-03', DAYS)).toMatchObject({ dateText: '—', tone: 'projection', actions: 'none', dayPnl: null });
  });
});

describe('messages', () => {
  it('formats the log toast, the count and the next step', () => {
    const preview = { targetProfit: 10.45, riskAmount: 5.23 };
    expect(logResultMessage('2026-11-03', 'win', preview)).toBe('2026-11-03: win · $10.45');
    expect(logResultMessage('2026-11-03', 'loss', preview)).toBe('2026-11-03: loss · -$5.23');
    expect(logResultMessage('2026-11-03', 'breakeven', preview)).toBe('2026-11-03: breakeven · $0.00');
    expect(tradesLoggedLabel(1)).toBe('1 trade logged');
    expect(tradesLoggedLabel(0)).toBe('0 trades logged');
    expect(nextStepLine(preview)).toBe('Next step from plan: win $10.45 / risk -$5.23');
  });
});

describe('calendar', () => {
  it('starts on the month of a date', () => {
    expect(monthStart('2026-03-17')).toEqual(new Date(2026, 2, 1));
    const now = new Date();
    expect(monthStart('')).toEqual(new Date(now.getFullYear(), now.getMonth(), 1));
  });

  it('builds day cells with entries, selection and today', () => {
    const cells = calendarCells(2026, 10, DAYS, '2026-11-03', '2026-11-02');
    expect(cells).toHaveLength(35);
    expect(cells[1]).toEqual({
      key: '2026-11-02',
      blank: false,
      day: 2,
      date: '2026-11-02',
      entry: DAYS['2026-11-02'],
      selected: false,
      today: true,
    });
    expect(cells[2]).toMatchObject({ selected: true, today: false, entry: DAYS['2026-11-03'] });
    expect(cells[34]).toEqual({ key: 'empty-34', blank: true });
  });

  it('finds the selected day in any month', () => {
    expect(selectedDayEntry(TRADES, '2026-11-02')).toMatchObject({ trades: 1, winTrades: 1 });
    expect(selectedDayEntry(TRADES, '2026-12-01')).toBeNull();
  });
});

describe('logDateError', () => {
  it('asks for a date when the logging date is cleared', () => {
    expect(logDateError('')).toBe('Pick a date to log this trade');
    expect(logDateError(null)).toBe('Pick a date to log this trade');
    expect(logDateError(undefined)).toBe('Pick a date to log this trade');
    expect(logDateError('2026-11')).toBe('Pick a date to log this trade');
  });

  it('accepts a picked date', () => {
    expect(logDateError('2026-11-29')).toBeNull();
  });
});
