import { adminSectionPath } from '../../lib/adminView.js';
import { V2_BASE } from '../../lib/basePath.js';

export const V2_DASHBOARD = `${V2_BASE}/dashboard`;
export const V2_ADMIN = `${V2_BASE}/admin`;

/** URL of a v2 admin section; Overview is the console root (/v2/admin). */
export function v2AdminPath(section) {
  return adminSectionPath(V2_BASE, section);
}

export const PRIMARY_NAV = [
  { id: 'overview', label: 'Overview', path: `${V2_DASHBOARD}/overview` },
  { id: 'log', label: 'Trade history', path: `${V2_DASHBOARD}/log` },
  { id: 'journal-book', label: 'Journal Book', path: `${V2_DASHBOARD}/journal-book` },
  { id: 'coach', label: 'AI Advisor', path: `${V2_DASHBOARD}/coach` },
  { id: 'calendar', label: 'Calendar', path: `${V2_DASHBOARD}/calendar` },
  { id: 'charts', label: 'Charts', path: `${V2_DASHBOARD}/charts` },
  { id: 'news', label: 'Economic Calendar', path: `${V2_DASHBOARD}/economic-calendar` },
  { id: 'macro', label: 'Macro', path: `${V2_DASHBOARD}/macro` },
  {
    id: 'technical-analysis',
    label: 'Technical Analysis',
    path: `${V2_DASHBOARD}/technical-analysis`,
    children: [
      { id: 'technical-atr', label: 'ATR', path: `${V2_DASHBOARD}/technical-analysis/atr` },
      { id: 'technical-sessions', label: 'Sessions', path: `${V2_DASHBOARD}/technical-analysis/sessions` },
    ],
  },
  {
    id: 'strategy-lab',
    label: 'Strategy Lab',
    path: `${V2_DASHBOARD}/strategy-lab`,
    children: [
      { id: 'strategy-lab-list', label: 'Strategies', path: `${V2_DASHBOARD}/strategy-lab`, end: true },
      { id: 'strategy-lab-replay', label: 'Manual Replay', path: `${V2_DASHBOARD}/strategy-lab/replay` },
      { id: 'strategy-lab-compare', label: 'Equity Compare', path: `${V2_DASHBOARD}/strategy-lab/compare` },
    ],
  },
  {
    id: 'chart',
    label: 'Trade Terminal',
    path: `${V2_DASHBOARD}/chart`,
    children: [
      { id: 'terminal-accounts', label: 'Execution Accounts', path: `${V2_DASHBOARD}/chart/accounts` },
      { id: 'terminal-copy', label: 'Copy Trader', path: `${V2_DASHBOARD}/chart/copy` },
      { id: 'terminal-trade', label: 'Terminal', path: `${V2_DASHBOARD}/chart`, end: true },
    ],
  },
  { id: 'compound', label: 'Compound', path: `${V2_DASHBOARD}/compound` },
  { id: 'leaderboard', label: 'Leaderboard', path: `${V2_DASHBOARD}/leaderboard` },
];

export const TRAILING_NAV = [
  { id: 'accounts', label: 'Accounts', path: `${V2_DASHBOARD}/accounts` },
  { id: 'settings', label: 'Settings', path: `${V2_DASHBOARD}/settings` },
];

export const ALL_NAV = [...PRIMARY_NAV, ...TRAILING_NAV];

const NAV_BY_ID = new Map(ALL_NAV.map((item) => [item.id, item]));

/** Grouped sections for the sidebar & mobile "More" sheet (keeps PRIMARY_NAV order intact). */
export const NAV_SECTIONS = [
  { id: 'journal', label: 'Journal', items: ['overview', 'log', 'journal-book', 'calendar', 'coach'] },
  { id: 'markets', label: 'Markets', items: ['charts', 'news', 'macro', 'technical-analysis'] },
  { id: 'execution', label: 'Execution', items: ['chart', 'strategy-lab', 'compound', 'leaderboard'] },
  { id: 'account', label: 'Workspace', items: ['accounts', 'settings'] },
].map((sec) => ({
  ...sec,
  items: sec.items.map((id) => NAV_BY_ID.get(id)).filter(Boolean),
}));

/** Primary destinations pinned to the 5-slot mobile bottom bar (5th slot opens "More" sheet). */
export const MOBILE_DOCK_IDS = ['overview', 'log', 'chart', 'calendar'];

/** Flattened searchable list of every nav destination (including child subpages) for ⌘K. */
export const ALL_DESTINATIONS = NAV_SECTIONS.flatMap((sec) => sec.items.flatMap((item) => (
  item.children?.length
    ? item.children.map((child) => ({
      id: child.id,
      iconId: child.id,
      label: child.label,
      group: item.label,
      section: sec.label,
      path: child.path,
      keywords: `${sec.label} ${item.label} ${child.label}`.toLowerCase(),
    }))
    : [{
      id: item.id,
      iconId: item.id,
      label: item.label,
      group: sec.label,
      section: sec.label,
      path: item.path,
      keywords: `${sec.label} ${item.label}`.toLowerCase(),
    }]
)));

/**
 * Routes under /v2/dashboard. `page` keys are resolved to components in V2Dashboard.jsx.
 * `fill` mirrors classic DashboardPage's fillHeight: the page manages its own scrolling.
 */
export const DASHBOARD_ROUTES = [
  { path: 'overview', page: 'overview', fill: true },
  { path: 'log', page: 'log', fill: true },
  { path: 'journal-book', page: 'journalBook', fill: true },
  { path: 'coach', page: 'coach', fill: true },
  { path: 'calendar', page: 'calendar', fill: true },
  { path: 'charts', page: 'charts', fill: true },
  { path: 'economic-calendar', page: 'news', fill: false },
  { path: 'economic-calendar/:eventId', page: 'predictionDetail', fill: true },
  { path: 'macro', page: 'macro', fill: false },
  { path: 'technical-analysis/atr', page: 'technicalAnalysisAtr', fill: false },
  { path: 'technical-analysis/sessions', page: 'technicalAnalysisSessions', fill: false },
  { path: 'technical-analysis', page: 'technicalAnalysis', fill: false },
  { path: 'chart/accounts', page: 'terminalAccounts', fill: false },
  { path: 'chart/copy', page: 'terminalCopy', fill: false },
  { path: 'chart', page: 'chart', fill: true },
  // Old bookmarks / classic tab alias.
  { path: 'checklist', page: 'chartRedirect', fill: true },
  { path: 'compound', page: 'compound', fill: true },
  { path: 'leaderboard', page: 'leaderboard', fill: false },
  { path: 'settings', page: 'settings', fill: false },
  { path: 'accounts', page: 'accounts', fill: false },
  { path: 'accounts/:accountId', page: 'accountDetail', fill: false },
  { path: 'strategy-lab', page: 'backtests', fill: true },
  // Static segments before :backtestId so names are not treated as ids.
  { path: 'strategy-lab/replay', page: 'manualReplay', fill: true },
  { path: 'strategy-lab/auto', page: 'autoBacktest', fill: true },
  { path: 'strategy-lab/compare', page: 'strategyCompare', fill: true },
  { path: 'strategy-lab/:backtestId', page: 'backtestDetail', fill: true },
  // Old /backtests[/:id] bookmarks.
  { path: 'backtests/*', page: 'strategyLabRedirect', fill: true },
];

export function navItemForPath(pathname) {
  return ALL_NAV.find((item) => pathname === item.path || pathname.startsWith(`${item.path}/`)) || null;
}

/** Topbar title for the current dashboard URL (some routes use a clearer label than the nav). */
export function topbarTitleForPath(pathname) {
  if (pathname.includes('/strategy-lab/replay')) return 'Manual Replay';
  if (pathname.includes('/strategy-lab/compare')) return 'Equity comparison';
  if (pathname.includes('/strategy-lab/auto')) return 'Auto backtest';
  if (pathname === `${V2_DASHBOARD}/technical-analysis/atr` || pathname.startsWith(`${V2_DASHBOARD}/technical-analysis/atr/`)) {
    return 'ATR';
  }
  if (pathname === `${V2_DASHBOARD}/technical-analysis/sessions` || pathname.startsWith(`${V2_DASHBOARD}/technical-analysis/sessions/`)) {
    return 'Sessions';
  }
  if (pathname === `${V2_DASHBOARD}/chart/accounts` || pathname.startsWith(`${V2_DASHBOARD}/chart/accounts/`)) {
    return 'Terminal Accounts';
  }
  if (pathname === `${V2_DASHBOARD}/chart/copy` || pathname.startsWith(`${V2_DASHBOARD}/chart/copy/`)) {
    return 'Copy Trader';
  }
  return navItemForPath(pathname)?.label ?? 'Dashboard';
}

/** Shorter topbar title for narrow phones (full title stays for desktop / a11y via title attr). */
const SHORT_TOPBAR_TITLES = {
  'Trade history': 'Log',
  'Journal Book': 'Journal',
  'Economic Calendar': 'Economic',
  'Technical Analysis': 'Technical',
  'Strategy Lab': 'Lab',
  'Trade Terminal': 'Terminal',
  'Terminal Accounts': 'Accounts',
  'Copy Trader': 'Copy',
  'Equity comparison': 'Compare',
  'Manual Replay': 'Replay',
  'Auto backtest': 'Auto',
  Leaderboard: 'Board',
};

export function topbarShortTitleForPath(pathname) {
  const full = topbarTitleForPath(pathname);
  return SHORT_TOPBAR_TITLES[full] || full;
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
  backtests: 'strategy-lab',
};

const ACCOUNT_SETTINGS_SECTIONS = new Set(['mt5-setup', 'setup', 'trading-accounts']);

/** Classic code navigates to `/dashboard` with `state.tab`; v2 turns that into a real URL. */
export function legacyTabToV2Path(tab, section = null) {
  if (tab === 'settings' && ACCOUNT_SETTINGS_SECTIONS.has(section)) return `${V2_DASHBOARD}/accounts`;
  const alias = String(TAB_ALIASES[tab] || tab || '');
  const [id, query] = alias.split('?');
  const item = ALL_NAV.find((n) => n.id === id);
  const path = item ? item.path : `${V2_DASHBOARD}/overview`;
  return query ? `${path}?${query}` : path;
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
