import { describe, expect, it } from 'vitest';
import { fmtDateLong } from './format.js';
import { isSyncedTrade } from './tradeLogView.js';
import {
  DELETE_TRADE_PROMPT,
  SCREENSHOT_LABEL_OPTIONS,
  TRADE_SESSION_OPTIONS,
  annotationDraft,
  annotationPayload,
  formatPriceDelta,
  formatTradeDuration,
  pastedImageItem,
  screenshotState,
  tradeDetailView,
} from './tradeDetail.js';

describe('options and prompt', () => {
  it('lists sessions and screenshot labels', () => {
    expect(TRADE_SESSION_OPTIONS.map((o) => o.label)).toEqual(['Select...', 'Asian', 'London', 'New York']);
    expect(SCREENSHOT_LABEL_OPTIONS.map((o) => o.value)).toEqual(['Entry', 'HTF', 'Exit', 'Other']);
  });

  it('words the delete confirm', () => {
    expect(DELETE_TRADE_PROMPT).toEqual({
      title: 'Delete trade?',
      message: 'This trade and its screenshots will be removed permanently.',
      confirmLabel: 'Delete',
      destructive: true,
    });
  });
});

describe('isSyncedTrade', () => {
  it('is true for API and investor-bridge trades only', () => {
    expect(isSyncedTrade({ source: 'api' })).toBe(true);
    expect(isSyncedTrade({ source: 'investor_bridge' })).toBe(true);
    expect(isSyncedTrade({ source: 'manual' })).toBe(false);
    expect(isSyncedTrade(null)).toBe(false);
  });
});

describe('annotation', () => {
  it('drafts from the trade', () => {
    expect(annotationDraft({ session: 'ny', r_value: 1.5, notes: 'ok' })).toEqual({ session: 'ny', rVal: 1.5, notes: 'ok' });
    expect(annotationDraft({ r_value: 0 })).toEqual({ session: '', rVal: 0, notes: '' });
    expect(annotationDraft({})).toEqual({ session: '', rVal: '', notes: '' });
  });

  it('turns blanks into null', () => {
    expect(annotationPayload({ session: '', rVal: '', notes: '' })).toEqual({ r_value: null, session: null, notes: null });
    expect(annotationPayload({ session: 'london', rVal: '2.5', notes: 'held' })).toEqual({ r_value: 2.5, session: 'london', notes: 'held' });
    expect(annotationPayload({ session: '', rVal: 0, notes: '' }).r_value).toBe(0);
  });
});

describe('tradeDetailView', () => {
  const cent = { id: 'a1', name: 'Cent', pnl_denomination: 'cent' };
  const resolve = (t) => (t.account_id === 'a1' ? cent : null);

  it('describes a synced trade', () => {
    const v = tradeDetailView({
      id: 't1', date: '2026-11-03', result: 'win', source: 'api', pnl_usd: 1250, r_value: 2,
      symbol: 'XAUUSD', direction: 'buy', ticket: 42, account_id: 'a1', session: 'london',
    }, { resolveTradeAccount: resolve });
    expect(v).toMatchObject({
      isSynced: true,
      isManual: false,
      sourceLabel: 'API',
      accountBadge: 'Cent',
      sessionBadge: 'London',
      dateLong: fmtDateLong('2026-11-03'),
      pnlLabel: 'PnL (¢)',
      pnl: '+¢1250.00',
      pnlTone: 'good',
      r: '+2.00R',
      rTone: 'good',
      showPosition: true,
      positionTitle: 'Synced from MT4/5',
      journalTitle: 'Your journal entry',
      ticket: 42,
      side: 'BUY',
    });
  });

  it('describes a manual trade without prices', () => {
    const v = tradeDetailView({ id: 't2', date: '2026-11-03', result: 'loss', source: 'manual', pnl_usd: -40 });
    expect(v).toMatchObject({
      isManual: true,
      sourceLabel: 'Manual',
      accountBadge: null,
      sessionBadge: null,
      pnlLabel: 'PnL (USD)',
      pnlTone: 'bad',
      showPosition: false,
      positionTitle: 'Position',
      journalTitle: 'Journal details',
      ticket: '—',
    });
  });

  it('shows the position block for a manual trade with a price', () => {
    expect(tradeDetailView({ id: 't3', date: '2026-11-03', result: 'be', entry_price: 0 }).showPosition).toBe(true);
  });
});

describe('pastedImageItem', () => {
  it('finds the first image item', () => {
    const png = { type: 'image/png' };
    expect(pastedImageItem([{ type: 'text/plain' }, png, { type: 'image/jpeg' }])).toBe(png);
    expect(pastedImageItem([{ type: 'text/plain' }])).toBeNull();
    expect(pastedImageItem(undefined)).toBeNull();
  });
});

describe('screenshotState', () => {
  it('hides the uploader while loading or full', () => {
    expect(screenshotState({ count: 0, loading: false, max: 3 })).toEqual({ showUploader: true, atLimit: false });
    expect(screenshotState({ count: 0, loading: true, max: 3 })).toEqual({ showUploader: false, atLimit: false });
    expect(screenshotState({ count: 3, loading: false, max: 3 })).toEqual({ showUploader: false, atLimit: true });
  });
});

describe('formatTradeDuration & formatPriceDelta', () => {
  it('formats holding durations cleanly across seconds, minutes, hours and days', () => {
    expect(formatTradeDuration('2026-12-18T08:56:00Z', '2026-12-18T08:56:45Z')).toBe('45s');
    expect(formatTradeDuration('2026-12-18T08:56:00Z', '2026-12-18T09:04:00Z')).toBe('8m');
    expect(formatTradeDuration('2026-12-18T08:00:00Z', '2026-12-18T10:15:00Z')).toBe('2h 15m');
    expect(formatTradeDuration('2026-12-18T08:00:00Z', '2026-12-19T12:00:00Z')).toBe('1d 4h');
    expect(formatTradeDuration(null, '2026-12-18T09:04:00Z')).toBeNull();
  });

  it('computes signed directional price move for BUY and SELL', () => {
    expect(formatPriceDelta(3704.81, 3708.3, 'sell')).toEqual({ text: '-3.49', tone: 'bad' });
    expect(formatPriceDelta(3704.81, 3708.3, 'buy')).toEqual({ text: '+3.49', tone: 'good' });
    expect(formatPriceDelta(1.085, 1.085, 'buy')).toEqual({ text: '0.000', tone: 'neutral' });
    expect(formatPriceDelta(null, 3708.3, 'buy')).toBeNull();
  });
});
