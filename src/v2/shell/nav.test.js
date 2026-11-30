import { describe, expect, it } from 'vitest';
import {
  ALL_NAV,
  DASHBOARD_ROUTES,
  NAV_PREF_KEY,
  PRIMARY_NAV,
  TRAILING_NAV,
  V2_ADMIN,
  V2_DASHBOARD,
  legacyTabToV2Path,
  navItemForPath,
  readNavPref,
  toClassicTarget,
  v2AdminPath,
  writeNavPref,
} from './nav.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

const throwingStorage = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
};

describe('nav items', () => {
  it('has the primary and trailing items in display order', () => {
    expect(PRIMARY_NAV.map((n) => n.id)).toEqual([
      'overview', 'log', 'journal-book', 'calendar', 'news', 'macro', 'backtests', 'chart', 'compound', 'leaderboard',
    ]);
    expect(TRAILING_NAV.map((n) => n.id)).toEqual(['accounts', 'settings']);
    expect(ALL_NAV).toHaveLength(12);
  });

  it('points every item at a defined dashboard route', () => {
    const routePaths = DASHBOARD_ROUTES.map((r) => `${V2_DASHBOARD}/${r.path}`);
    for (const item of ALL_NAV) expect(routePaths).toContain(item.path);
  });

  it('gives every dashboard route a unique path and page key', () => {
    const paths = DASHBOARD_ROUTES.map((r) => r.path);
    const pages = DASHBOARD_ROUTES.map((r) => r.page);
    expect(new Set(paths).size).toBe(paths.length);
    expect(new Set(pages).size).toBe(pages.length);
  });

  it('marks the same routes as fill-height as classic DashboardPage does', () => {
    const fill = DASHBOARD_ROUTES.filter((r) => r.fill).map((r) => r.path).sort();
    expect(fill).toEqual([
      'backtests', 'backtests/:backtestId',
      'chart', 'checklist', 'compound', 'journal-book', 'log', 'overview',
    ]);
  });
});

describe('navItemForPath', () => {
  it('matches exact item paths', () => {
    expect(navItemForPath('/v2/dashboard/log')?.id).toBe('log');
    expect(navItemForPath('/v2/dashboard/economic-calendar')?.id).toBe('news');
    expect(navItemForPath('/v2/dashboard/macro')?.id).toBe('macro');
  });

  it('matches nested paths to their parent item', () => {
    expect(navItemForPath('/v2/dashboard/accounts/42')?.id).toBe('accounts');
    expect(navItemForPath('/v2/dashboard/backtests/abc')?.id).toBe('backtests');
    expect(navItemForPath('/v2/dashboard/economic-calendar/foo')?.id).toBe('news');
  });

  it('does not match prefixes that are not path segments', () => {
    expect(navItemForPath('/v2/dashboard/logbook')).toBeNull();
  });

  it('returns null outside the dashboard', () => {
    expect(navItemForPath('/v2/login')).toBeNull();
  });
});

describe('legacyTabToV2Path', () => {
  it('maps plain tabs to their URL', () => {
    expect(legacyTabToV2Path('calendar')).toBe('/v2/dashboard/calendar');
    expect(legacyTabToV2Path('backtests')).toBe('/v2/dashboard/backtests');
    expect(legacyTabToV2Path('macro')).toBe('/v2/dashboard/macro');
  });

  it('applies the same aliases as classic DashboardPage', () => {
    expect(legacyTabToV2Path('news')).toBe('/v2/dashboard/overview');
    expect(legacyTabToV2Path('economic-calendar')).toBe('/v2/dashboard/economic-calendar');
    expect(legacyTabToV2Path('world-news')).toBe('/v2/dashboard/overview');
    expect(legacyTabToV2Path('ai-advisor')).toBe('/v2/dashboard/overview');
    expect(legacyTabToV2Path('setup')).toBe('/v2/dashboard/accounts');
    expect(legacyTabToV2Path('trading-accounts')).toBe('/v2/dashboard/accounts');
  });

  it('sends account-related settings sections to Accounts', () => {
    expect(legacyTabToV2Path('settings', 'mt5-setup')).toBe('/v2/dashboard/accounts');
    expect(legacyTabToV2Path('settings', 'setup')).toBe('/v2/dashboard/accounts');
    expect(legacyTabToV2Path('settings', 'trading-accounts')).toBe('/v2/dashboard/accounts');
    expect(legacyTabToV2Path('settings', 'profile')).toBe('/v2/dashboard/settings');
  });

  it('falls back to overview for missing or unknown tabs', () => {
    expect(legacyTabToV2Path(undefined)).toBe('/v2/dashboard/overview');
    expect(legacyTabToV2Path('nope')).toBe('/v2/dashboard/overview');
  });
});

describe('toClassicTarget', () => {
  it('turns state-driven tabs into classic router state', () => {
    expect(toClassicTarget('/v2/dashboard/log')).toEqual({ to: '/dashboard', state: { tab: 'log' } });
    expect(toClassicTarget('/v2/dashboard/settings/')).toEqual({ to: '/dashboard', state: { tab: 'settings' } });
  });

  it('keeps URL-driven pages as URLs', () => {
    expect(toClassicTarget('/v2/dashboard/accounts/42')).toEqual({ to: '/dashboard/accounts/42', state: undefined });
    expect(toClassicTarget('/v2/share/abc')).toEqual({ to: '/share/abc', state: undefined });
  });

  it('opens the classic Overview for v2-only pages', () => {
    expect(toClassicTarget('/v2/dashboard/economic-calendar')).toEqual({ to: '/dashboard', state: { tab: 'overview' } });
    expect(toClassicTarget('/v2/dashboard/macro')).toEqual({ to: '/dashboard', state: { tab: 'overview' } });
    expect(toClassicTarget('/v2/dashboard/journal-book')).toEqual({ to: '/dashboard', state: { tab: 'overview' } });
  });

  it('maps the v2 root to the classic root', () => {
    expect(toClassicTarget('/v2')).toEqual({ to: '/', state: undefined });
  });

  it('opens classic Admin for every admin section', () => {
    expect(toClassicTarget('/v2/admin')).toEqual({ to: '/admin', state: undefined });
    expect(toClassicTarget('/v2/admin/users')).toEqual({ to: '/admin', state: undefined });
    expect(toClassicTarget('/v2/administrator')).toEqual({ to: '/administrator', state: undefined });
  });
});

describe('admin paths', () => {
  it('puts Overview at the console root and the rest below it', () => {
    expect(V2_ADMIN).toBe('/v2/admin');
    expect(v2AdminPath('overview')).toBe('/v2/admin');
    expect(v2AdminPath('siac')).toBe('/v2/admin/siac');
  });
});

describe('nav preference', () => {
  it('defaults to side', () => {
    expect(readNavPref(memoryStorage())).toBe('side');
    expect(readNavPref(null)).toBe('side');
  });

  it('round-trips dock', () => {
    const s = memoryStorage();
    writeNavPref(s, 'dock');
    expect(s.data[NAV_PREF_KEY]).toBe('dock');
    expect(readNavPref(s)).toBe('dock');
  });

  it('ignores unknown stored values', () => {
    expect(readNavPref(memoryStorage({ [NAV_PREF_KEY]: 'banana' }))).toBe('side');
  });

  it('survives storage that throws', () => {
    expect(readNavPref(throwingStorage)).toBe('side');
    expect(() => writeNavPref(throwingStorage, 'dock')).not.toThrow();
  });
});
