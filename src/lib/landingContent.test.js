import { describe, expect, it } from 'vitest';
import {
  FAQS,
  FEATURE_SECTIONS,
  INSTALL_STEPS,
  HERO_TRUST,
  MOCK_CALENDAR,
  MOCK_CALENDAR_MONTH,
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
  it('lists nav anchors in page order, without the removed sections', () => {
    const expectedAnchors = ['#features'];
    if (SIAC_ENABLED) expectedAnchors.push('#siac');
    expectedAnchors.push('#install', '#leaderboard', '#faq');
    expect(NAV_LINKS.map((l) => l.href)).toEqual(expectedAnchors);
    // The #install section says "nothing to install": the link must not say Install.
    expect(NAV_LINKS.find((l) => l.href === '#install').label).toBe('MT5 sync');
  });

  it('keeps section content and counts', () => {
    expect(FEATURE_SECTIONS.map((f) => f.mock)).toEqual(['journal', 'analytics', 'calendar', 'share', 'public']);
    expect(INSTALL_STEPS).toHaveLength(4);
    expect(FAQS).toHaveLength(SIAC_ENABLED ? 7 : 5);
    // The biggest objection to connecting MT5 is answered first.
    expect(FAQS[0].q).toBe('Is the investor password safe to share?');
    expect(HERO_TRUST).toHaveLength(3);
    expect(TICKER_ITEMS).toContain('MT5 auto-sync');
    expect(STAT_TILES.map((s) => s.v)).toEqual(['58%', '1.7x', 'R', '24/7']);
    expect(SIAC_MOCK_RULES.filter((r) => r.pass)).toHaveLength(5);
    expect(SIAC_STEPS).toHaveLength(3);
  });

  it('describes a real, Monday-first sample month with no weekend trading', () => {
    // June 2026 starts on a Monday, so the grid needs no leading blanks.
    expect(MOCK_CALENDAR_MONTH).toBe('June 2026');
    expect(new Date(2026, 5, 1).getDay()).toBe(1);
    expect(MOCK_CALENDAR.map((c) => c.day)).toEqual(Array.from({ length: 21 }, (_, i) => String(i + 1)));
    const weekend = MOCK_CALENDAR.filter((_, i) => i % 7 >= 5);
    expect(weekend.every((c) => c.tone === null)).toBe(true);
    expect(MOCK_CALENDAR.filter((_, i) => i % 7 < 5).some((c) => c.tone === null)).toBe(false);
  });

  it('describes the sample checklist', () => {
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
    expect(a.header[0]).toEqual({ path: '/dashboard', label: 'Open Journal', secondary: true });
    expect(a.header[1]).toMatchObject({ label: 'Open Admin' });
    expect(a.header[1].href).toMatch(/\/v2\/admin$/);
    expect(a.hero[0]).toMatchObject({ label: 'Open Admin' });
    expect(a.hero[0].href).toMatch(/\/v2\/admin$/);
    expect(a.hero[1]).toEqual({ path: '/dashboard', label: 'Open Journal', secondary: true });
    expect(a.install).toMatchObject({ label: 'Open Admin' });
    expect(a.install.href).toMatch(/\/v2\/admin$/);
    expect(a.final).toMatchObject({ label: 'Open Admin Panel' });
    expect(a.final.href).toMatch(/\/v2\/admin$/);
  });
});
