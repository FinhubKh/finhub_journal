import { describe, expect, it } from 'vitest';
import { SHARE_PAGE_SIZE, avgLossOf, gateHeadline, riskBadgeLabel, shareDateRange, sharePage, shareSubtitle } from './shareView.js';

const trades = Array.from({ length: 45 }, (_, i) => ({ id: i }));

describe('sharePage', () => {
  it('pages 20 at a time and clamps the page', () => {
    expect(SHARE_PAGE_SIZE).toBe(20);
    expect(sharePage(trades, 1)).toMatchObject({ totalPages: 3, pageSafe: 1, pageStart: 0 });
    expect(sharePage(trades, 1).pageTrades).toHaveLength(20);
    expect(sharePage(trades, 3).pageTrades.map((t) => t.id)).toEqual([40, 41, 42, 43, 44]);
    expect(sharePage(trades, 9)).toMatchObject({ pageSafe: 3, pageStart: 40 });
    expect(sharePage([], 1)).toMatchObject({ totalPages: 1, pageSafe: 1, pageTrades: [] });
  });
});

describe('avgLossOf', () => {
  it('averages the size of losing trades', () => {
    expect(avgLossOf([{ result: 'loss', pnl_usd: -30 }, { result: 'loss', pnl_usd: -10 }, { result: 'win', pnl_usd: 50 }])).toBe(20);
    expect(avgLossOf([])).toBe(0);
    expect(avgLossOf(undefined)).toBe(0);
  });
});

describe('gateHeadline', () => {
  it('prefers the trade count, then the owner, then the feature', () => {
    expect(gateHeadline({ tradeCount: 120 })).toBe('Viewing 3 of 120 Trades');
    expect(gateHeadline({ ownerName: 'Dara' })).toBe("Unlock Dara's Full Journal");
    expect(gateHeadline({ feature: 'calendar' })).toBe('Unlock the Full Calendar');
    expect(gateHeadline({})).toBe('Unlock the Full Trade Log');
  });
});

describe('riskBadgeLabel', () => {
  it('labels eligible tracks only', () => {
    expect(riskBadgeLabel({ risk_eligible: true, risk_track: 'ea' })).toBe('EA Safe');
    expect(riskBadgeLabel({ risk_eligible: true, risk_track: 'master' })).toBe('Master');
    expect(riskBadgeLabel({ risk_eligible: false, risk_track: 'master' })).toBeNull();
    expect(riskBadgeLabel({ risk_eligible: true, risk_track: null })).toBeNull();
    expect(riskBadgeLabel(null)).toBeNull();
  });
});

describe('shareSubtitle', () => {
  it('lists type, currency and broker', () => {
    expect(shareSubtitle({ account_type: 'live', pnl_denomination: 'cent', broker: 'Exness' })).toBe('Live · Cent account · Exness');
    expect(shareSubtitle({ account_type: 'demo', pnl_denomination: 'usd' })).toBe('Demo · Standard USD');
  });
});

describe('shareDateRange', () => {
  it('formats empty, single-day and multi-day ranges', () => {
    expect(shareDateRange([])).toBe('');
    expect(shareDateRange([{ date: '2026-11-11' }])).toBe('11 Nov 2026');
    expect(shareDateRange([{ date: '2026-11-13' }, { date: '2026-11-11' }])).toBe('11 Nov 2026 – 13 Nov 2026');
  });
});
