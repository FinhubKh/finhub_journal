import { accountTypeLabel, pnlDenominationLabel } from './accounts.js';
import { SIAC_ENABLED } from './siacView.js';
import { TEAMS_ENABLED } from './teams.js';

/** Pure admin-console logic shared by classic AdminPage and the v2 admin: sections, tables, details. */

export const ADMIN_SECTIONS = [
  { id: 'overview', label: 'Overview', group: 'General', title: 'Overview', subtitle: 'Platform health at a glance' },
  { id: 'users', label: 'Users', group: 'People', title: 'Users', subtitle: 'Roles and account access' },
  { id: 'teams', label: 'Teams', group: 'People', title: 'Teams', subtitle: 'Leaderboard teams across the platform' },
  { id: 'accounts', label: 'Accounts', group: 'Trading', title: 'Trading accounts', subtitle: 'All linked broker / EA accounts' },
  { id: 'limits', label: 'Limits', group: 'Trading', title: 'Limits', subtitle: 'How many accounts and strategies each user can create' },
  { id: 'siac', label: 'SIAC rules', group: 'Eligibility', title: 'SIAC rules', subtitle: 'Eligibility thresholds and labels' },
];

export const DEFAULT_ADMIN_SECTION = 'overview';

const SEARCHABLE = new Set(['users', 'accounts', 'teams']);

function sectionVisible(item) {
  if (!TEAMS_ENABLED && item.id === 'teams') return false;
  if (!SIAC_ENABLED && item.id === 'siac') return false;
  return true;
}

/** Sections currently shown in the admin nav (Teams / SIAC hidden while their flags are false). */
export function visibleAdminSections() {
  return ADMIN_SECTIONS.filter(sectionVisible);
}

/** The section with this id, or null. Hidden team section returns null while disabled. */
export function adminSection(id) {
  const item = ADMIN_SECTIONS.find((s) => s.id === id) || null;
  if (!item || !sectionVisible(item)) return null;
  return item;
}

/** [[group, sections]] in display order. */
export function adminSectionGroups() {
  const map = new Map();
  for (const item of visibleAdminSections()) {
    if (!map.has(item.group)) map.set(item.group, []);
    map.get(item.group).push(item);
  }
  return [...map.entries()];
}

/** Users, Accounts and Teams have a search field. */
export function isSearchableSection(id) {
  return SEARCHABLE.has(id);
}

/** The SIAC rules load and save on their own, so they have no Refresh. */
export function sectionHasRefresh(id) {
  return id !== 'siac';
}

/** URL of an admin section under `base` ('' classic, '/v2'). Overview is the console root. */
export function adminSectionPath(base, id) {
  const root = `${base}/admin`;
  return !id || id === DEFAULT_ADMIN_SECTION ? root : `${root}/${id}`;
}

export const ADMIN_COPY = {
  loading: 'Loading admin data…',
  loadError: 'Could not load admin data. Run backend/schema_profiles_admin.sql in Supabase.',
  search: 'Search…',
  noUsers: 'No users match your search.',
  noAccounts: 'No accounts match your search.',
  noTeams: 'No teams found.',
  customLimit: 'Custom limit for this user',
};

export function indexById(rows) {
  const map = {};
  (rows || []).forEach((row) => { map[row.id] = row; });
  return map;
}

export function adminSearchQuery(search) {
  return String(search ?? '').trim().toLowerCase();
}

function has(value, q) {
  return Boolean(value?.toLowerCase().includes(q));
}

function emailOf(userById, id) {
  return userById?.[id]?.email || '';
}

/** `q` is an adminSearchQuery(). */
export function filterAdminUsers(users, q) {
  return (users || []).filter((u) => !q || has(u.email, q) || has(u.display_name, q));
}

export function filterAdminAccounts(accounts, q, userById) {
  return (accounts || []).filter((a) => !q
    || has(a.name, q)
    || has(a.broker, q)
    || emailOf(userById, a.user_id).toLowerCase().includes(q));
}

export function filterAdminTeams(teams, q, userById) {
  return (teams || []).filter((t) => !q
    || has(t.name, q)
    || has(t.tag, q)
    || emailOf(userById, t.created_by).toLowerCase().includes(q));
}

export function adminNavCounts({ users, teams, accounts }) {
  return { users: (users || []).length, teams: (teams || []).length, accounts: (accounts || []).length };
}

/** Users with a custom account or backtest limit. */
export function limitOverrideCount(users) {
  return (users || []).filter((u) => u.max_trading_accounts_override != null || u.max_backtests_override != null).length;
}

/** Overview tiles; each opens `section`. Teams tile omitted while TEAMS_ENABLED is false. */
export function adminOverviewTiles({ stats, accounts, teams }) {
  const tiles = [
    { id: 'users', label: 'Users', value: stats?.total_users ?? '—', section: 'users' },
    { id: 'accounts', label: 'Trading accounts', value: stats?.total_accounts ?? '—', section: 'accounts' },
    {
      id: 'investor',
      label: 'Investor-synced accounts',
      value: (accounts || []).filter((a) => a.connection_status === 'investor').length,
      section: 'accounts',
    },
  ];
  if (TEAMS_ENABLED) {
    tiles.push({ id: 'teams', label: 'Teams', value: (teams || []).length, section: 'teams' });
  }
  return tiles;
}

/** "used / limit" for a usage cell; `custom` when the user has an override. */
export function usageView(used, override, fallback) {
  return { used: used ?? 0, limit: override ?? fallback ?? null, custom: override != null };
}

/** Owner / creator cell: the email, else the first 8 characters of the id. */
export function ownerLabel(userById, userId) {
  return emailOf(userById, userId) || (userId ? String(userId).slice(0, 8) : '');
}

export function adminUserRow(user, appLimits) {
  return {
    id: user.id,
    name: user.display_name || '—',
    email: user.email || '',
    role: user.role || '',
    isAdmin: user.role === 'admin',
    accounts: usageView(user.account_count, user.max_trading_accounts_override, appLimits?.maxTradingAccounts),
    backtests: usageView(user.backtest_count, user.max_backtests_override, appLimits?.maxBacktests),
  };
}

export function adminAccountRow(account, userById) {
  return {
    id: account.id,
    name: account.name,
    broker: account.broker || '',
    owner: ownerLabel(userById, account.user_id),
    type: accountTypeLabel(account.account_type) || '—',
    pnlMode: pnlDenominationLabel(account.pnl_denomination),
  };
}

export function formatAdminDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
}

export function adminTeamRow(team, userById) {
  return {
    id: team.id,
    name: team.name,
    tag: `[${team.tag}]`,
    creator: ownerLabel(userById, team.created_by),
    created: formatAdminDate(team.created_at),
  };
}

export function deleteUserPrompt(user) {
  return {
    title: `Delete user ${user.email}?`,
    message: 'Permanently deletes the auth account and all journal data.',
    confirmLabel: 'Delete user',
    destructive: true,
  };
}

export function deleteAccountPrompt(account) {
  return {
    title: `Delete account "${account.name}"?`,
    message: 'Removes the trading account and all linked synced trades.',
    confirmLabel: 'Delete',
    destructive: true,
  };
}

export function deleteTeamPrompt(team) {
  return {
    title: `Delete team "${team.name}"?`,
    message: 'Permanently removes the team. Members will be detached.',
    confirmLabel: 'Delete',
    destructive: true,
  };
}

export const DELETE_FAILED = {
  user: 'Could not delete user.',
  account: 'Could not delete account.',
  team: 'Could not delete team.',
};

// ── Detail views ───────────────────────────────────────

export const DETAIL_COPY = {
  loadingUser: 'Loading user…',
  loadingAccount: 'Loading account…',
  userError: 'Could not load user detail.',
  accountError: 'Could not load account detail.',
  noAccounts: 'No trading accounts.',
  noTeams: 'Not on any team.',
  noTrades: 'No trades yet.',
};

export function formatAdminMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
}

/** 'good' / 'bad' for a P&L amount, 'neutral' for zero or no number. */
export function moneyTone(value) {
  const n = Number(value);
  if (value == null || !Number.isFinite(n) || n === 0) return 'neutral';
  return n > 0 ? 'good' : 'bad';
}

export function formatWinRate(wins, total) {
  const t = Number(total) || 0;
  if (!t) return '—';
  return `${(((Number(wins) || 0) / t) * 100).toFixed(1)}%`;
}

function siacStatus(account) {
  if (!account.risk_track) return 'Not set';
  return `${account.risk_track}${account.risk_eligible ? ' · eligible' : ' · open'}`;
}

/** The user detail: header, stats, accounts and teams. `data` is admin_get_user_detail's result. */
export function userDetailView(data) {
  const profile = data?.profile || null;
  const summary = data?.summary || {};
  const accounts = data?.accounts || [];
  const teams = data?.teams || [];
  return {
    profile,
    title: profile?.display_name || profile?.email || 'User detail',
    subtitle: profile?.email || '',
    stats: [
      { label: 'Role', value: profile?.role || '—' },
      { label: 'Joined', value: formatAdminDate(profile?.created_at) },
      { label: 'Accounts', value: summary.account_count ?? accounts.length },
      { label: 'Trades', value: summary.trade_count ?? 0 },
      { label: 'Total PnL', value: formatAdminMoney(summary.total_pnl), tone: moneyTone(summary.total_pnl) },
    ],
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      meta: [accountTypeLabel(a.account_type), a.broker].filter(Boolean).join(' · ') || '—',
      siac: siacStatus(a),
      trades: a.trade_count ?? 0,
      pnl: formatAdminMoney(a.total_pnl),
      pnlTone: moneyTone(a.total_pnl),
    })),
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      meta: `[${t.tag}] · ${t.role || 'member'}`,
      joined: formatAdminDate(t.joined_at),
    })),
  };
}

function yesNo(value) {
  return value ? 'Yes' : 'No';
}

/** The account detail: header, settings, performance, SIAC and trades. `data` is admin_get_account_detail's result. */
export function accountDetailView(data) {
  const account = data?.account || null;
  const owner = data?.owner || null;
  const stats = data?.stats || {};
  const trades = data?.trades || data?.recent_trades || [];
  const failed = Array.isArray(account?.risk_failed_rules) ? account.risk_failed_rules : [];
  return {
    account,
    owner,
    title: account?.name || 'Account detail',
    subtitle: owner?.email ? `Owner · ${owner.email}` : '',
    info: [
      { label: 'Type', value: accountTypeLabel(account?.account_type) || '—' },
      { label: 'Broker', value: account?.broker || '—' },
      { label: 'PnL mode', value: account?.pnl_denomination ? pnlDenominationLabel(account.pnl_denomination) : '—' },
      { label: 'Starting balance', value: formatAdminMoney(account?.starting_balance) },
      { label: 'Connection', value: account?.connection_status || '—' },
      { label: 'Public', value: yesNo(account?.is_public) },
      { label: 'Default', value: yesNo(account?.is_default) },
      { label: 'Created', value: formatAdminDate(account?.created_at) },
    ],
    performance: [
      { label: 'Trades', value: stats.trade_count ?? 0 },
      { label: 'Win rate', value: formatWinRate(stats.wins, stats.trade_count) },
      { label: 'Wins / Losses', value: `${stats.wins ?? 0} / ${stats.losses ?? 0}` },
      { label: 'Total PnL', value: formatAdminMoney(stats.total_pnl), tone: moneyTone(stats.total_pnl) },
      { label: 'Gross win', value: formatAdminMoney(stats.gross_win) },
      { label: 'Gross loss', value: formatAdminMoney(stats.gross_loss) },
      { label: 'Max drawdown', value: formatAdminMoney(stats.max_dd) },
      { label: 'Stats updated', value: formatAdminDate(stats.updated_at) },
    ],
    siac: [
      { label: 'Track', value: account?.risk_track || 'Not set' },
      { label: 'Eligible', value: account?.risk_track ? yesNo(account.risk_eligible) : '—' },
      { label: 'Failed rules', value: failed.length ? failed.join(', ') : 'None' },
      { label: 'Checked', value: formatAdminDate(account?.risk_checked_at) },
    ],
    trades: trades.map((t) => ({
      id: t.id,
      date: t.date || formatAdminDate(t.close_time),
      symbol: t.symbol || '—',
      side: t.direction || '—',
      result: t.result || '—',
      pnl: formatAdminMoney(t.pnl_usd),
      pnlTone: moneyTone(t.pnl_usd),
      r: t.r_value ?? '—',
      ticket: t.ticket ?? '—',
    })),
  };
}
