import { adminSectionPath } from '../../lib/adminView.js';
import { V2_BASE, stripBase } from '../../lib/basePath.js';

export const V2_DASHBOARD = `${V2_BASE}/dashboard`;
export const V2_ADMIN = `${V2_BASE}/admin`;

/** URL of a v2 admin section; Overview is the console root (/v2/admin). */
export function v2AdminPath(section) {
  return adminSectionPath(V2_BASE, section);
}

export const PRIMARY_NAV = [
  { id: 'overview', label: 'Overview', path: `${V2_DASHBOARD}/overview` },
  { id: 'log', label: 'Log', path: `${V2_DASHBOARD}/log` },
  { id: 'journal-book', label: 'Journal Book', path: `${V2_DASHBOARD}/journal-book` },
  { id: 'calendar', label: 'Calendar', path: `${V2_DASHBOARD}/calendar` },
  { id: 'news', label: 'News', path: `${V2_DASHBOARD}/economic-calendar` },
  { id: 'macro', label: 'Macro', path: `${V2_DASHBOARD}/macro` },
  { id: 'backtests', label: 'Backtests', path: `${V2_DASHBOARD}/backtests` },
  { id: 'chart', label: 'Chart', path: `${V2_DASHBOARD}/chart` },
  { id: 'compound', label: 'Compound', path: `${V2_DASHBOARD}/compound` },
  { id: 'leaderboard', label: 'Leaderboard', path: `${V2_DASHBOARD}/leaderboard` },
];

export const TRAILING_NAV = [
  { id: 'accounts', label: 'Accounts', path: `${V2_DASHBOARD}/accounts` },
  { id: 'settings', label: 'Settings', path: `${V2_DASHBOARD}/settings` },
];

export const ALL_NAV = [...PRIMARY_NAV, ...TRAILING_NAV];

/**
 * Routes under /v2/dashboard. `page` keys are resolved to components in V2Dashboard.jsx.
 * `fill` mirrors classic DashboardPage's fillHeight: the page manages its own scrolling.
 */
export const DASHBOARD_ROUTES = [
  { path: 'overview', page: 'overview', fill: true },
  { path: 'log', page: 'log', fill: true },
  { path: 'journal-book', page: 'journalBook', fill: true },
  { path: 'calendar', page: 'calendar', fill: false },
  { path: 'economic-calendar', page: 'news', fill: false },
  { path: 'economic-calendar/:eventId', page: 'predictionDetail', fill: false },
  { path: 'macro', page: 'macro', fill: false },
  { path: 'chart', page: 'chart', fill: true },
  // Old bookmarks / classic tab alias.
  { path: 'checklist', page: 'chartRedirect', fill: true },
  { path: 'compound', page: 'compound', fill: true },
  { path: 'leaderboard', page: 'leaderboard', fill: false },
  { path: 'settings', page: 'settings', fill: false },
  { path: 'accounts', page: 'accounts', fill: false },
  { path: 'accounts/:accountId', page: 'accountDetail', fill: false },
  { path: 'backtests', page: 'backtests', fill: true },
  { path: 'backtests/:backtestId', page: 'backtestDetail', fill: true },
];

export function navItemForPath(pathname) {
  return ALL_NAV.find((item) => pathname === item.path || pathname.startsWith(`${item.path}/`)) || null;
}

/** Classic tab aliases (DashboardPage.jsx; classic has no economic calendar any more, v2 does). */
const TAB_ALIASES = {
  news: 'overview',
  'economic-calendar': 'news',
  'world-news': 'overview',
  'ai-advisor': 'overview',
  checklist: 'chart',
  setup: 'accounts',
  'trading-accounts': 'accounts',
};

const ACCOUNT_SETTINGS_SECTIONS = new Set(['mt5-setup', 'setup', 'trading-accounts']);

/** Classic code navigates to `/dashboard` with `state.tab`; v2 turns that into a real URL. */
export function legacyTabToV2Path(tab, section = null) {
  if (tab === 'settings' && ACCOUNT_SETTINGS_SECTIONS.has(section)) return `${V2_DASHBOARD}/accounts`;
  const id = TAB_ALIASES[tab] || tab;
  const item = ALL_NAV.find((n) => n.id === id);
  return item ? item.path : `${V2_DASHBOARD}/overview`;
}

/** Tabs classic renders from router state rather than the URL. */
const CLASSIC_STATE_TABS = new Set(['overview', 'log', 'calendar', 'checklist', 'compound', 'leaderboard', 'settings']);

/** v2-only pages: classic has no version, so they open the classic Overview. */
const V2_ONLY_PAGES = new Set(['economic-calendar', 'macro', 'chart', 'journal-book']);

/** Where "Open in classic" and "Back to classic" go for a v2 pathname. */
export function toClassicTarget(pathname) {
  const classic = stripBase(V2_BASE, pathname);
  // Classic Admin keeps its section in component state, so every v2 admin section opens /admin.
  if (/^\/admin(\/|$)/.test(classic)) return { to: '/admin', state: undefined };
  const match = classic.match(/^\/dashboard\/([a-z-]+)\/?$/);
  if (match && CLASSIC_STATE_TABS.has(match[1])) return { to: '/dashboard', state: { tab: match[1] } };
  if (match && V2_ONLY_PAGES.has(match[1])) return { to: '/dashboard', state: { tab: 'overview' } };
  return { to: classic, state: undefined };
}

export const NAV_PREF_KEY = 'finhub:v2:nav';

/** 'side' (sidebar) or 'dock'. Storage may be missing or throw (private mode). */
export function readNavPref(storage) {
  try {
    return storage?.getItem(NAV_PREF_KEY) === 'dock' ? 'dock' : 'side';
  } catch {
    return 'side';
  }
}

export function writeNavPref(storage, mode) {
  try {
    storage?.setItem(NAV_PREF_KEY, mode);
  } catch {
    /* storage unavailable: preference just won't persist */
  }
}
