import { describe, expect, it } from 'vitest';
import { tradePnlDenomination } from './accounts.js';
import { fmtDateTimeShort, fmtPnlStrict, fmtPrice } from './format.js';
import {
  LOG_EMPTY_FILTERS,
  RESULT_OPTIONS,
  SESSION_OPTIONS,
  countLabel,
  dateRangeLabel,
  dateRangePresets,
  hasActiveFilters,
  logSubtitle,
  orderedDateRange,
  pageInfo,
  pagerText,
  resultTone,
  rowNounFor,
  tradeRowView,
} from './tradeLogView.js';

describe('filter options', () => {
  it('match the classic filters', () => {
    expect(LOG_EMPTY_FILTERS).toEqual({ result: '', session: '', from: '', to: '' });
    expect(RESULT_OPTIONS.map((o) => o.value)).toEqual(['', 'win', 'loss', 'be', 'deposit', 'withdrawal']);
    expect(SESSION_OPTIONS.map((o) => o.value)).toEqual(['', 'asian', 'london', 'ny']);
  });
});

describe('pageInfo', () => {
  it('computes pages and the visible range', () => {
    expect(pageInfo(120, 2, 50)).toEqual({ totalPages: 3, pageSafe: 2, pageStart: 50, pageEnd: 100 });
    expect(pageInfo(120, 3, 50)).toEqual({ totalPages: 3, pageSafe: 3, pageStart: 100, pageEnd: 120 });
  });

  it('clamps the page into range', () => {
    expect(pageInfo(120, 9, 50).pageSafe).toBe(3);
    expect(pageInfo(120, 0, 50).pageSafe).toBe(1);
  });

  it('handles an empty list', () => {
    expect(pageInfo(0, 1, 50)).toEqual({ totalPages: 1, pageSafe: 1, pageStart: 0, pageEnd: 0 });
  });
});

describe('nouns and labels', () => {
  it('uses the cashflow noun for cashflow filters', () => {
    expect(rowNounFor('')).toBe('trade');
    expect(rowNounFor('win')).toBe('trade');
    expect(rowNounFor('deposit')).toBe('deposit');
    expect(rowNounFor('withdrawal')).toBe('withdrawal');
  });

  it('pluralises counts', () => {
    expect(countLabel(1, 'trade')).toBe('1 trade');
    expect(countLabel(0, 'trade')).toBe('0 trades');
    expect(countLabel(3, 'deposit')).toBe('3 deposits');
  });

  it('detects active filters', () => {
    expect(hasActiveFilters(LOG_EMPTY_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...LOG_EMPTY_FILTERS, session: 'london' })).toBe(true);
  });
});

describe('logSubtitle', () => {
  it('describes the portfolio view', () => {
    expect(logSubtitle({ isPortfolio: true, balance: 1500, denomination: 'usd', total: 42, noun: 'trade' }))
      .toBe('All accounts · Balance $1500.00 · 42 trades');
  });

  it('names the account and mentions filtering', () => {
    expect(logSubtitle({
      isPortfolio: false,
      accountName: 'Main',
      balance: null,
      total: 5,
      noun: 'trade',
      filtered: true,
      unfilteredTotal: 80,
    })).toBe('Main · 5 trades · filtered from 80');
  });

  it('falls back to "Account" and skips "filtered from 0"', () => {
    expect(logSubtitle({ isPortfolio: false, total: 1, noun: 'trade', filtered: true, unfilteredTotal: 0 }))
      .toBe('Account · 1 trade');
  });
});

describe('pagerText', () => {
  it('shows a range when there is more than one page', () => {
    expect(pagerText({ total: 120, pageStart: 50, pageEnd: 100, pageSize: 50, noun: 'trade' }))
      .toBe('Showing 51–100 of 120');
  });

  it('shows a count when everything fits', () => {
    expect(pagerText({ total: 7, pageStart: 0, pageEnd: 7, pageSize: 50, noun: 'trade' })).toBe('7 trades');
  });
});

describe('resultTone', () => {
  it('maps results to tones', () => {
    for (const r of ['win', 'deposit', 'credit', 'bonus']) expect(resultTone(r)).toBe('good');
    for (const r of ['loss', 'withdrawal', 'charge']) expect(resultTone(r)).toBe('bad');
    expect(resultTone('be')).toBe('warn');
    expect(resultTone(undefined)).toBe('warn');
  });
});

describe('tradeRowView', () => {
  const account = { name: 'Main', pnl_denomination: 'usd' };
  const resolveTradeAccount = () => account;
  const trade = {
    id: 't1',
    date: '2026-03-02',
    symbol: 'EURUSD',
    direction: 'buy',
    lot_size: 0.5,
    entry_price: 1.08123,
    exit_price: 1.08456,
    open_time: '2026-03-02T08:00:00Z',
    close_time: '2026-03-02T10:30:00Z',
    result: 'win',
    r_value: 1.5,
    pnl_usd: 166.5,
    session: 'london',
    notes: 'Clean breakout',
    source: 'manual',
  };

  it('formats a manual trade', () => {
    expect(tradeRowView(trade, { avgLoss: 100, resolveTradeAccount })).toEqual({
      id: 't1',
      isCashflow: false,
      clickable: true,
      deletable: true,
      date: '2 Mar 2026',
      dateCompact: '2 Mar',
      symbol: 'EURUSD',
      side: 'BUY',
      lot: '0.50',
      open: fmtPrice(1.08123),
      close: fmtPrice(1.08456),
      openedAt: fmtDateTimeShort('2026-03-02T08:00:00Z'),
      closedAt: fmtDateTimeShort('2026-03-02T10:30:00Z'),
      account: 'Main',
      resultLabel: 'win',
      resultShort: 'win',
      resultTone: 'good',
      r: '+1.50R',
      rTone: 'good',
      pnl: fmtPnlStrict(166.5, tradePnlDenomination(trade, resolveTradeAccount)),
      pnlTone: 'good',
      session: 'London',
      notes: 'Clean breakout',
    });
  });

  it('does not allow deleting synced trades', () => {
    expect(tradeRowView({ ...trade, source: 'api' }, { resolveTradeAccount }).deletable).toBe(false);
    expect(tradeRowView({ ...trade, source: 'investor_bridge' }, { resolveTradeAccount }).deletable).toBe(false);
  });

  it('marks losses and break-evens', () => {
    const loss = tradeRowView({ ...trade, result: 'loss', r_value: -1, pnl_usd: -100 }, { resolveTradeAccount });
    expect([loss.resultTone, loss.rTone, loss.pnlTone]).toEqual(['bad', 'bad', 'bad']);
    const be = tradeRowView({ ...trade, result: 'be', r_value: 0, pnl_usd: 0 }, { resolveTradeAccount });
    expect([be.resultTone, be.rTone, be.pnlTone, be.r]).toEqual(['warn', 'warn', 'good', '—']);
  });

  it('renders cashflow rows without trade fields', () => {
    const view = tradeRowView({
      id: 'cash-9',
      date: '2026-03-01',
      result: 'deposit',
      pnl_usd: 1000,
      notes: null,
      isCashflow: true,
    }, { resolveTradeAccount: () => null });
    expect(view).toMatchObject({
      isCashflow: true,
      clickable: false,
      deletable: false,
      symbol: '—',
      side: '—',
      open: '—',
      close: '—',
      openedAt: '—',
      closedAt: '—',
      account: '—',
      resultLabel: 'Deposit',
      resultShort: 'Dep',
      resultTone: 'good',
      dateCompact: '1 Mar',
      r: '—',
      rTone: 'neutral',
      session: '—',
      notes: '—',
    });
  });

  it('falls back to the stored account label', () => {
    expect(tradeRowView({ ...trade, account: 'Legacy' }, { resolveTradeAccount: () => null }).account).toBe('Legacy');
  });
});

describe('sessionLabel', () => {
  it('uses the full session name, capitalizing unknown values', async () => {
    const { sessionLabel, SESSION_OPTIONS } = await import('./tradeLogView.js');
    expect(sessionLabel('ny')).toBe('New York');
    expect(sessionLabel('london')).toBe('London');
    expect(sessionLabel('sydney')).toBe('Sydney');
    expect(SESSION_OPTIONS.map((o) => o.label)).toEqual(['All sessions', 'Asian', 'London', 'New York']);
  });
});

describe('dateRangePresets and dateRangeLabel', () => {
  const now = new Date(2026, 10, 28); // 28 Nov 2026

  it('builds local date presets', () => {
    const byId = Object.fromEntries(dateRangePresets(now).map((p) => [p.id, p]));
    expect(byId.today).toMatchObject({ from: '2026-11-28', to: '2026-11-28' });
    expect(byId['7d']).toMatchObject({ from: '2026-11-22', to: '2026-11-28' });
    expect(byId['30d']).toMatchObject({ from: '2026-10-30', to: '2026-11-28' });
    expect(byId.month).toMatchObject({ from: '2026-11-01', to: '2026-11-28' });
    expect(byId.prevMonth).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('formats compact range labels', () => {
    expect(dateRangeLabel('', '', now)).toBe('Any time');
    expect(dateRangeLabel('2026-11-28', '2026-11-28', now)).toBe('28 Nov');
    expect(dateRangeLabel('2026-11-01', '2026-11-28', now)).toBe('1 Nov – 28 Nov');
    expect(dateRangeLabel('2026-11-01', '', now)).toBe('From 1 Nov');
    expect(dateRangeLabel('', '2026-11-28', now)).toBe('Until 28 Nov');
    expect(dateRangeLabel('2025-12-20', '2026-01-05', now)).toBe('20 Dec 2025 – 5 Jan 2026');
  });
});

describe('date range order', () => {
  const now = new Date(2026, 10, 28); // 28 Nov 2026

  it('orders a reversed range and leaves open or ordered ranges alone', () => {
    expect(orderedDateRange('2026-11-28', '2026-11-01')).toEqual({ from: '2026-11-01', to: '2026-11-28' });
    expect(orderedDateRange('2026-11-01', '2026-11-28')).toEqual({ from: '2026-11-01', to: '2026-11-28' });
    expect(orderedDateRange('2026-11-05', '2026-11-05')).toEqual({ from: '2026-11-05', to: '2026-11-05' });
    expect(orderedDateRange('2026-11-05', '')).toEqual({ from: '2026-11-05', to: '' });
    expect(orderedDateRange('', '2026-11-05')).toEqual({ from: '', to: '2026-11-05' });
    expect(orderedDateRange('', '')).toEqual({ from: '', to: '' });
  });

  it('never prints a reversed range', () => {
    expect(dateRangeLabel('2026-11-28', '2026-11-01', now)).toBe('1 Nov – 28 Nov');
    expect(dateRangeLabel('2026-01-05', '2025-12-20', now)).toBe('20 Dec 2025 – 5 Jan 2026');
  });
});
