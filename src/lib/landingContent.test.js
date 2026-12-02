import { describe, expect, it } from 'vitest';
import {
  FAQS,
  FEATURE_SECTIONS,
  INSTALL_STEPS,
  MOCK_CALENDAR,
  MOCK_CHECKLIST,
  NAV_LINKS,
  SIAC_MOCK_RULES,
  SIAC_STEPS,
  STAT_TILES,
  TICKER_ITEMS,
  landingCtas,
} from './landingContent.js';
import { SIAC_ENABLED } from './siacView.js';

describe('content', () => {
  it('keeps classic section anchors and counts', () => {
    const expectedAnchors = ['#platform', '#leaderboard', '#features'];
    if (SIAC_ENABLED) expectedAnchors.push('#siac');
    expectedAnchors.push('#how-it-works', '#install', '#faq');
    expect(NAV_LINKS.map((l) => l.href)).toEqual(expectedAnchors);
    expect(FEATURE_SECTIONS.map((f) => f.mock)).toEqual(['journal', 'analytics', 'calendar', 'checklist']);
    expect(INSTALL_STEPS).toHaveLength(4);
    expect(FAQS).toHaveLength(SIAC_ENABLED ? 7 : 5);
    expect(TICKER_ITEMS).toContain('MT5 auto-sync');
    expect(STAT_TILES.map((s) => s.v)).toEqual(['58%', '1.7x', 'R', '24/7']);
    expect(SIAC_MOCK_RULES.filter((r) => r.pass)).toHaveLength(5);
    expect(SIAC_STEPS).toHaveLength(3);
  });

  it('describes the sample calendar and checklist', () => {
    expect(MOCK_CALENDAR).toHaveLength(22);
    expect(MOCK_CALENDAR.slice(0, 2).every((c) => c.day === '')).toBe(true);
    expect(MOCK_CALENDAR[2]).toEqual({ day: '1', tone: 'win' });
    expect(MOCK_CHECKLIST.items).toHaveLength(4);
    expect(MOCK_CHECKLIST.done).toBe(3);
  });
});

describe('landingCtas', () => {
  it('sends guests to sign up / sign in', () => {
    const c = landingCtas({ isAuthenticated: false, isAdmin: false });
    expect(c.header).toEqual([
      { path: '/login', label: 'Sign in', secondary: true },
      { path: '/login?mode=signup', label: 'Get started' },
    ]);
    expect(c.hero).toEqual([
      { path: '/login?mode=signup', label: 'Start for free' },
      { path: '/login', label: 'Sign in', secondary: true },
    ]);
    expect(c.install).toEqual({ path: '/login?mode=signup', label: 'Sign up free' });
    expect(c.final).toEqual({ path: '/login?mode=signup', label: 'Get started free' });
  });

  it('sends traders to the journal and admins to admin', () => {
    const t = landingCtas({ isAuthenticated: true, isAdmin: false });
    expect(t.header).toEqual([{ path: '/dashboard', label: 'Open Journal' }]);
    expect(t.hero).toEqual([{ path: '/dashboard', label: 'Go to Journal' }]);
    expect(t.install).toEqual({ path: '/dashboard/accounts?add=1', label: 'Connect MetaTrader' });
    expect(t.final).toEqual({ path: '/dashboard', label: 'Open your journal' });

    const a = landingCtas({ isAuthenticated: true, isAdmin: true });
    expect(a.header).toEqual([
      { path: '/dashboard', label: 'Open Journal', secondary: true },
      { path: '/admin', label: 'Open Admin' },
    ]);
    expect(a.hero).toEqual([
      { path: '/admin', label: 'Open Admin' },
      { path: '/dashboard', label: 'Open Journal', secondary: true },
    ]);
    expect(a.install).toEqual({ path: '/admin', label: 'Open Admin' });
    expect(a.final).toEqual({ path: '/admin', label: 'Open Admin Panel' });
  });
});
