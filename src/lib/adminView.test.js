import { describe, expect, it } from 'vitest';
import {
  ADMIN_SECTIONS,
  accountDetailView,
  adminAccountRow,
  adminNavCounts,
  adminOverviewTiles,
  adminSearchQuery,
  adminSection,
  adminSectionGroups,
  adminSectionPath,
  adminTeamRow,
  adminUserRow,
  deleteAccountPrompt,
  deleteTeamPrompt,
  deleteUserPrompt,
  filterAdminAccounts,
  filterAdminTeams,
  filterAdminUsers,
  formatAdminDate,
  formatAdminMoney,
  formatWinRate,
  indexById,
  isSearchableSection,
  limitOverrideCount,
  moneyTone,
  ownerLabel,
  sectionHasRefresh,
  usageView,
  userDetailView,
} from './adminView.js';

const USERS = [
  { id: 'u1', email: 'ana@x.io', display_name: 'Ana', role: 'admin', account_count: 2, backtest_count: 1, max_trading_accounts_override: 5, max_backtests_override: null },
  { id: 'u2', email: 'bo@x.io', display_name: null, role: 'user', account_count: 0, backtest_count: 0, max_trading_accounts_override: null, max_backtests_override: null },
];
const BY_ID = indexById(USERS);
const ACCOUNTS = [
  { id: 'a1', user_id: 'u1', name: 'Main', broker: 'Exness', account_type: 'prop', pnl_denomination: 'cent', connection_status: 'investor' },
  { id: 'a2', user_id: 'u9abcdef12345', name: 'Side', broker: null, account_type: 'live', pnl_denomination: 'usd', connection_status: 'manual' },
];
const TEAMS = [
  { id: 't1', name: 'Bulls', tag: 'BULL', created_by: 'u2', created_at: '2026-01-02T03:04:05Z' },
  { id: 't2', name: 'Bears', tag: 'BEAR', created_by: 'gone-user-id', created_at: null },
];

describe('sections', () => {
  it('keeps the classic order, titles and groups', () => {
    expect(ADMIN_SECTIONS.map((s) => s.id)).toEqual(['overview', 'users', 'teams', 'accounts', 'limits', 'siac']);
    expect(adminSection('accounts')).toMatchObject({ label: 'Accounts', title: 'Trading accounts', subtitle: 'All linked broker / EA accounts' });
    expect(adminSection('nope')).toBeNull();
    expect(adminSection('teams')).toBeNull(); // hidden while TEAMS_ENABLED is false
    expect(adminSection('siac')).toBeNull(); // hidden while SIAC_ENABLED is false
    expect(adminSectionGroups().map(([g, items]) => [g, items.length])).toEqual([
      ['General', 1], ['People', 1], ['Trading', 2],
    ]);
  });

  it('knows which sections search and refresh', () => {
    expect(ADMIN_SECTIONS.filter((s) => isSearchableSection(s.id)).map((s) => s.id)).toEqual(['users', 'teams', 'accounts']);
    expect(sectionHasRefresh('siac')).toBe(false);
    expect(sectionHasRefresh('limits')).toBe(true);
  });

  it('builds section URLs', () => {
    expect(adminSectionPath('/v2', 'overview')).toBe('/v2/admin');
    expect(adminSectionPath('/v2', undefined)).toBe('/v2/admin');
    expect(adminSectionPath('/v2', 'users')).toBe('/v2/admin/users');
    expect(adminSectionPath('', 'siac')).toBe('/admin/siac');
  });
});

describe('search', () => {
  it('matches users by email or name', () => {
    expect(adminSearchQuery('  ANA ')).toBe('ana');
    expect(adminSearchQuery(undefined)).toBe('');
    expect(filterAdminUsers(USERS, '').length).toBe(2);
    expect(filterAdminUsers(USERS, 'ana').map((u) => u.id)).toEqual(['u1']);
    expect(filterAdminUsers(USERS, 'bo@').map((u) => u.id)).toEqual(['u2']);
    expect(filterAdminUsers(undefined, 'x')).toEqual([]);
  });

  it('matches accounts by name, broker or owner email', () => {
    expect(filterAdminAccounts(ACCOUNTS, 'exness', BY_ID).map((a) => a.id)).toEqual(['a1']);
    expect(filterAdminAccounts(ACCOUNTS, 'side', BY_ID).map((a) => a.id)).toEqual(['a2']);
    expect(filterAdminAccounts(ACCOUNTS, 'ana@', BY_ID).map((a) => a.id)).toEqual(['a1']);
  });

  it('matches teams by name, tag or creator email', () => {
    expect(filterAdminTeams(TEAMS, 'bear', BY_ID).map((t) => t.id)).toEqual(['t2']);
    expect(filterAdminTeams(TEAMS, 'bo@x', BY_ID).map((t) => t.id)).toEqual(['t1']);
  });
});

describe('counts and tiles', () => {
  it('counts the nav badges and custom limits', () => {
    expect(adminNavCounts({ users: USERS, teams: TEAMS, accounts: ACCOUNTS })).toEqual({ users: 2, teams: 2, accounts: 2 });
    expect(limitOverrideCount(USERS)).toBe(1);
    expect(limitOverrideCount(undefined)).toBe(0);
  });

  it('builds the overview tiles', () => {
    expect(adminOverviewTiles({ stats: { total_users: 9, total_accounts: 12 }, accounts: ACCOUNTS, teams: TEAMS })).toEqual([
      { id: 'users', label: 'Users', value: 9, section: 'users' },
      { id: 'accounts', label: 'Trading accounts', value: 12, section: 'accounts' },
      { id: 'investor', label: 'Investor-synced accounts', value: 1, section: 'accounts' },
    ]);
    expect(adminOverviewTiles({ stats: {}, accounts: [], teams: [] })[0].value).toBe('—');
  });
});

describe('rows', () => {
  it('builds usage cells', () => {
    expect(usageView(2, 5, 3)).toEqual({ used: 2, limit: 5, custom: true });
    expect(usageView(undefined, null, 3)).toEqual({ used: 0, limit: 3, custom: false });
    expect(usageView(1, null, undefined)).toEqual({ used: 1, limit: null, custom: false });
  });

  it('builds user rows', () => {
    expect(adminUserRow(USERS[0], { maxTradingAccounts: 2, maxBacktests: 4 })).toEqual({
      id: 'u1',
      name: 'Ana',
      email: 'ana@x.io',
      role: 'admin',
      isAdmin: true,
      accounts: { used: 2, limit: 5, custom: true },
      backtests: { used: 1, limit: 4, custom: false },
    });
    expect(adminUserRow(USERS[1], null)).toMatchObject({ name: '—', isAdmin: false, accounts: { used: 0, limit: null, custom: false } });
  });

  it('builds account rows with labels', () => {
    expect(adminAccountRow(ACCOUNTS[0], BY_ID)).toEqual({
      id: 'a1', name: 'Main', broker: 'Exness', owner: 'ana@x.io', type: 'Prop / Challenge', pnlMode: 'Cent account',
    });
    expect(adminAccountRow(ACCOUNTS[1], BY_ID)).toMatchObject({ broker: '', owner: 'u9abcdef', type: 'Live', pnlMode: 'Standard USD' });
    expect(ownerLabel(BY_ID, undefined)).toBe('');
  });

  it('builds team rows', () => {
    expect(adminTeamRow(TEAMS[0], BY_ID)).toMatchObject({ name: 'Bulls', tag: '[BULL]', creator: 'bo@x.io' });
    expect(adminTeamRow(TEAMS[0], BY_ID).created).toBe(new Date('2026-01-02T03:04:05Z').toLocaleString());
    expect(adminTeamRow(TEAMS[1], BY_ID)).toMatchObject({ creator: 'gone-use', created: '—' });
  });
});

describe('delete prompts', () => {
  it('keeps the classic wording', () => {
    expect(deleteUserPrompt(USERS[0])).toEqual({
      title: 'Delete user ana@x.io?',
      message: 'Permanently deletes the auth account and all journal data.',
      confirmLabel: 'Delete user',
      destructive: true,
    });
    expect(deleteAccountPrompt(ACCOUNTS[0]).title).toBe('Delete account "Main"?');
    expect(deleteTeamPrompt(TEAMS[0])).toMatchObject({ title: 'Delete team "Bulls"?', message: 'Permanently removes the team. Members will be detached.' });
  });
});

describe('formatting', () => {
  it('formats money, dates, win rates and P&L tones', () => {
    expect(formatAdminMoney(1234.5)).toBe((1234.5).toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }));
    expect(formatAdminMoney('x')).toBe('—');
    expect(formatAdminMoney(undefined)).toBe('—');
    expect(formatAdminDate('')).toBe('—');
    expect(formatAdminDate('not a date')).toBe('—');
    expect(formatWinRate(1, 3)).toBe('33.3%');
    expect(formatWinRate(1, 0)).toBe('—');
    expect(moneyTone(5)).toBe('good');
    expect(moneyTone(-0.5)).toBe('bad');
    expect(moneyTone(0)).toBe('neutral');
    expect(moneyTone(null)).toBe('neutral');
  });
});

describe('userDetailView', () => {
  it('reads the RPC result', () => {
    const view = userDetailView({
      profile: { id: 'u1', email: 'ana@x.io', display_name: 'Ana', role: 'admin', created_at: null },
      summary: { trade_count: 7, total_pnl: -12 },
      accounts: [
        { id: 'a1', name: 'Main', account_type: 'prop', broker: 'Exness', risk_track: 'master', risk_eligible: true, trade_count: 7, total_pnl: -12 },
        { id: 'a2', name: 'Bare', risk_track: null },
      ],
      teams: [{ id: 't1', name: 'Bulls', tag: 'BULL', role: null, joined_at: null }],
    });
    expect(view.title).toBe('Ana');
    expect(view.subtitle).toBe('ana@x.io');
    expect(view.stats.map((s) => [s.label, s.value])).toEqual([
      ['Role', 'admin'], ['Joined', '—'], ['Accounts', 2], ['Trades', 7], ['Total PnL', formatAdminMoney(-12)],
    ]);
    expect(view.stats[4].tone).toBe('bad');
    expect(view.accounts[0]).toMatchObject({ meta: 'Prop / Challenge · Exness', siac: 'master · eligible', trades: 7, pnlTone: 'bad' });
    expect(view.accounts[1]).toMatchObject({ meta: '—', siac: 'Not set', trades: 0, pnl: '—' });
    expect(view.teams[0]).toEqual({ id: 't1', name: 'Bulls', meta: '[BULL] · member', joined: '—' });
  });

  it('has a title while loading', () => {
    expect(userDetailView(null)).toMatchObject({ profile: null, title: 'User detail', subtitle: '', accounts: [], teams: [] });
  });
});

describe('accountDetailView', () => {
  it('reads the RPC result', () => {
    const view = accountDetailView({
      account: { id: 'a1', name: 'Main', account_type: 'prop', pnl_denomination: 'cent', is_public: true, is_default: false, risk_track: 'ea', risk_eligible: false, risk_failed_rules: ['history_6m', 'max_dd_10pct'] },
      owner: { id: 'u1', email: 'ana@x.io' },
      stats: { trade_count: 4, wins: 3, losses: 1, total_pnl: 10 },
      recent_trades: [{ id: 'x1', close_time: null, symbol: 'XAUUSD', direction: 'buy', result: 'win', pnl_usd: 10, r_value: 1.5, ticket: 77 }],
    });
    expect(view.title).toBe('Main');
    expect(view.subtitle).toBe('Owner · ana@x.io');
    expect(view.info.map((s) => s.value)).toEqual(['Prop / Challenge', '—', 'Cent account', '—', '—', 'Yes', 'No', '—']);
    expect(view.performance.slice(0, 4).map((s) => s.value)).toEqual([4, '75.0%', '3 / 1', formatAdminMoney(10)]);
    expect(view.siac.map((s) => s.value)).toEqual(['ea', 'No', 'history_6m, max_dd_10pct', '—']);
    expect(view.trades).toEqual([{ id: 'x1', date: '—', symbol: 'XAUUSD', side: 'buy', result: 'win', pnl: formatAdminMoney(10), pnlTone: 'good', r: 1.5, ticket: 77 }]);
  });

  it('has a title while loading and no SIAC track', () => {
    const view = accountDetailView(null);
    expect(view).toMatchObject({ account: null, title: 'Account detail', subtitle: '', trades: [] });
    expect(view.siac.map((s) => s.value)).toEqual(['Not set', '—', 'None', '—']);
  });
});
