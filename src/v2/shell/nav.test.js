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
  topbarTitleForPath,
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
      'overview', 'log', 'journal-book', 'coach', 'calendar', 'charts', 'news', 'macro', 'technical-analysis', 'strategy-lab', 'chart', 'compound', 'leaderboard',
    ]);
    expect(TRAILING_NAV.map((n) => n.id)).toEqual(['accounts', 'settings']);
    expect(ALL_NAV).toHaveLength(15);
  });

  it('points every item and child item at a defined dashboard route', () => {
    const routePaths = DASHBOARD_ROUTES.map((r) => `${V2_DASHBOARD}/${r.path}`);
    for (const item of ALL_NAV) {
      expect(routePaths).toContain(item.path);
      for (const child of item.children || []) {
        expect(routePaths).toContain(child.path);
      }
    }
  });

  it('gives every dashboard route a unique path and page key', () => {
    const paths = DASHBOARD_ROUTES.map((r) => r.path);
    const pages = DASHBOARD_ROUTES.map((r) => r.page);
    expect(new Set(paths).size).toBe(paths.length);
    expect(new Set(pages).size).toBe(pages.length);
  });

  it('marks the routes that manage their own scrolling as fill-height', () => {
    const fill = DASHBOARD_ROUTES.filter((r) => r.fill).map((r) => r.path).sort();
    expect(fill).toEqual([
      'backtests/*', 'calendar', 'chart', 'charts', 'checklist', 'coach', 'compound', 'economic-calendar/:eventId',
      'journal-book', 'log', 'overview',
      'strategy-lab', 'strategy-lab/:backtestId', 'strategy-lab/auto', 'strategy-lab/compare', 'strategy-lab/replay',
    ]);
  });
});

describe('topbarTitleForPath', () => {
  it('uses Strategy Lab subpage titles', () => {
    expect(topbarTitleForPath('/v2/dashboard/strategy-lab')).toBe('Strategy Lab');
    expect(topbarTitleForPath('/v2/dashboard/strategy-lab/replay')).toBe('Manual Replay');
    expect(topbarTitleForPath('/v2/dashboard/strategy-lab/compare')).toBe('Equity comparison');
    expect(topbarTitleForPath('/v2/dashboard/strategy-lab/auto')).toBe('Auto backtest');
    expect(navItemForPath('/v2/dashboard/strategy-lab/replay')?.id).toBe('strategy-lab');
    const lab = PRIMARY_NAV.find((n) => n.id === 'strategy-lab');
    expect(lab?.children?.map((c) => c.id)).toEqual(['strategy-lab-list', 'strategy-lab-replay', 'strategy-lab-compare']);
  });

  it('uses Trade Terminal dropdown titles', () => {
    expect(topbarTitleForPath('/v2/dashboard/chart')).toBe('Trade Terminal');
    expect(topbarTitleForPath('/v2/dashboard/chart/accounts')).toBe('Terminal Accounts');
    expect(topbarTitleForPath('/v2/dashboard/chart/copy')).toBe('Copy Trader');
    expect(navItemForPath('/v2/dashboard/chart/accounts')?.id).toBe('chart');
    expect(navItemForPath('/v2/dashboard/chart/copy')?.id).toBe('chart');
  });

  it('uses Technical Analysis dropdown titles', () => {
    expect(topbarTitleForPath('/v2/dashboard/technical-analysis')).toBe('Technical Analysis');
    expect(topbarTitleForPath('/v2/dashboard/technical-analysis/atr')).toBe('ATR');
    expect(topbarTitleForPath('/v2/dashboard/technical-analysis/sessions')).toBe('Sessions');
    expect(navItemForPath('/v2/dashboard/technical-analysis/atr')?.id).toBe('technical-analysis');
    expect(navItemForPath('/v2/dashboard/technical-analysis/sessions')?.id).toBe('technical-analysis');
    const ta = PRIMARY_NAV.find((n) => n.id === 'technical-analysis');
    expect(ta?.children?.map((c) => c.id)).toEqual(['technical-atr', 'technical-sessions']);
  });

  it('uses Trade history for the log route', () => {
    expect(navItemForPath('/v2/dashboard/log')?.label).toBe('Trade history');
    expect(topbarTitleForPath('/v2/dashboard/log')).toBe('Trade history');
  });
});

describe('navItemForPath', () => {
  it('matches exact item paths', () => {
    expect(navItemForPath('/v2/dashboard/log')?.id).toBe('log');
    expect(navItemForPath('/v2/dashboard/economic-calendar')?.id).toBe('news');
    expect(navItemForPath('/v2/dashboard/economic-calendar')?.label).toBe('Economic Calendar');
    expect(topbarTitleForPath('/v2/dashboard/economic-calendar')).toBe('Economic Calendar');
    expect(navItemForPath('/v2/dashboard/macro')?.id).toBe('macro');
    expect(navItemForPath('/v2/dashboard/charts')?.id).toBe('charts');
    expect(navItemForPath('/v2/dashboard/charts')?.label).toBe('Charts');
    expect(topbarTitleForPath('/v2/dashboard/charts')).toBe('Charts');
    expect(navItemForPath('/v2/dashboard/technical-analysis')?.id).toBe('technical-analysis');
    expect(topbarTitleForPath('/v2/dashboard/technical-analysis')).toBe('Technical Analysis');
    expect(navItemForPath('/v2/dashboard/coach')?.id).toBe('coach');
    expect(topbarTitleForPath('/v2/dashboard/coach')).toBe('AI Advisor');
    expect(navItemForPath('/v2/dashboard/calendar')?.id).toBe('calendar');
    expect(topbarTitleForPath('/v2/dashboard/calendar')).toBe('Calendar');
  });

  it('matches nested paths to their parent item', () => {
    expect(navItemForPath('/v2/dashboard/accounts/42')?.id).toBe('accounts');
    expect(navItemForPath('/v2/dashboard/strategy-lab/abc')?.id).toBe('strategy-lab');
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
    expect(legacyTabToV2Path('backtests')).toBe('/v2/dashboard/strategy-lab');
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
