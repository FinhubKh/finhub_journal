import { describe, expect, it } from 'vitest';
import {
  JOIN_TEAM_TABS,
  TEAM_DEFAULT_COLOR,
  createTeamBody,
  createTeamDraft,
  inviteCopyLabel,
  joinTeamBody,
  joinTeamDraft,
  publishedTeamAccounts,
  rpcErrorMessage,
  teamAccountOptions,
  teamColorOptions,
  teamMemberCountLabel,
  teamMemberView,
  teamSummary,
  upperInput,
  validateJoinTeam,
} from './teams.js';

const MEMBERS = [
  { memberId: 'm1', rank: 1, displayName: 'Ana', role: 'leader', accountName: 'Main', accountType: 'prop', pnlDenomination: 'usd', totalPnl: 120.5, tradeCount: 10, wins: 6, winRate: 60, shareToken: 'tok' },
  { memberId: 'm2', rank: 2, displayName: 'Bo', role: 'member', accountName: 'Cents', accountType: 'live', pnlDenomination: 'cent', totalPnl: -5000, tradeCount: 5, wins: 1, winRate: 20, shareToken: null },
  { memberId: 'm3', rank: 3, displayName: 'Cy', role: 'member', accountName: null, accountType: null, pnlDenomination: 'usd', totalPnl: 0, tradeCount: 0, wins: 0, winRate: 0 },
];

describe('rpcErrorMessage', () => {
  it('reads the PostgREST message, else the raw text', () => {
    expect(rpcErrorMessage('{"code":"P0001","message":"A team with this name already exists."}')).toBe('A team with this name already exists.');
    expect(rpcErrorMessage('{"code":"P0001"}')).toBe('{"code":"P0001"}');
    expect(rpcErrorMessage('<html>Bad gateway</html>')).toBe('<html>Bad gateway</html>');
    expect(rpcErrorMessage('  ')).toBe('');
    expect(rpcErrorMessage(undefined)).toBe('');
  });
});

describe('teamSummary', () => {
  it('totals members with PnL in USD', () => {
    expect(teamSummary(MEMBERS)).toEqual({
      memberCount: 3,
      totalTrades: 15,
      avgWinRate: 47,
      pnlLabel: '+$70.50',
      pnlTone: 'good',
    });
  });

  it('handles an empty or losing team', () => {
    expect(teamSummary(null)).toEqual({ memberCount: 0, totalTrades: 0, avgWinRate: 0, pnlLabel: '$0.00', pnlTone: 'good' });
    expect(teamSummary([MEMBERS[1]]).pnlTone).toBe('bad');
  });
});

describe('teamMemberView', () => {
  it('builds the row', () => {
    expect(teamMemberView(MEMBERS[0])).toEqual({
      key: 'm1',
      rank: 1,
      displayName: 'Ana',
      isLeader: true,
      accountName: 'Main',
      accountType: 'Prop / Challenge',
      winRate: 60,
      tradeCount: 10,
      pnlLabel: '+$120.50',
      pnlTone: 'good',
      shareToken: 'tok',
    });
    expect(teamMemberView(MEMBERS[1])).toMatchObject({ isLeader: false, pnlLabel: '-¢5000.00', pnlTone: 'bad', shareToken: null });
    expect(teamMemberView(MEMBERS[2])).toMatchObject({ accountName: '', accountType: '', pnlTone: 'good', shareToken: null });
  });
});

describe('labels', () => {
  it('words the copy button and member counts', () => {
    expect(inviteCopyLabel(null)).toBe('Copy');
    expect(inviteCopyLabel('copied')).toBe('Copied!');
    expect(inviteCopyLabel('failed')).toBe('Copy failed');
    expect(teamMemberCountLabel(1)).toBe('1 member');
    expect(teamMemberCountLabel(4)).toBe('4 members');
    expect(teamMemberCountLabel(undefined)).toBe('0 members');
  });

  it('names the colours', () => {
    expect(teamColorOptions(['#7c3aed', '#123456'])).toEqual([
      { value: '#7c3aed', label: 'Violet' },
      { value: '#123456', label: '#123456' },
    ]);
    expect(teamColorOptions()).toHaveLength(8);
    expect(teamColorOptions()[0].value).toBe(TEAM_DEFAULT_COLOR);
  });

  it('lists the join tabs', () => {
    expect(JOIN_TEAM_TABS.map((t) => t.id)).toEqual(['browse', 'code']);
  });
});

describe('accounts', () => {
  const accounts = [
    { id: 'a', name: 'Main', account_type: 'prop', is_public: true },
    { id: 'b', name: 'Private', account_type: 'live', is_public: false },
  ];

  it('keeps published accounts and builds the options', () => {
    expect(publishedTeamAccounts(accounts).map((a) => a.id)).toEqual(['a']);
    expect(publishedTeamAccounts(undefined)).toEqual([]);
    expect(teamAccountOptions(publishedTeamAccounts(accounts))).toEqual([
      { value: '', label: '-- Select Published Account --' },
      { value: 'a', label: 'Main (Prop / Challenge)' },
    ]);
    expect(teamAccountOptions([], 'Select published account')).toEqual([{ value: '', label: 'Select published account' }]);
    expect(teamAccountOptions([{ id: 'c', name: 'Untyped', account_type: null }])[1]).toEqual({ value: 'c', label: 'Untyped' });
  });
});

describe('create', () => {
  it('starts blank in violet and trims the body', () => {
    expect(createTeamDraft()).toEqual({ name: '', tag: '', description: '', color: '#7c3aed', accountId: '' });
    expect(createTeamBody({ name: ' Bulls ', tag: ' bull ', description: ' Go ', color: '#2563eb', accountId: '' })).toEqual({
      name: 'Bulls', tag: 'BULL', description: 'Go', color: '#2563eb', accountId: null,
    });
    expect(createTeamBody({ ...createTeamDraft(), accountId: 'a' }).accountId).toBe('a');
    expect(upperInput('a1b2')).toBe('A1B2');
    expect(upperInput(null)).toBe('');
  });
});

describe('join', () => {
  it('checks in the classic order', () => {
    expect(validateJoinTeam(joinTeamDraft())).toBe('Please select a team to join.');
    expect(validateJoinTeam({ ...joinTeamDraft(), tab: 'code', inviteCode: '  ' })).toBe('Please enter a team invite code.');
    expect(validateJoinTeam({ ...joinTeamDraft(), teamId: 't1' })).toBeNull();
    expect(validateJoinTeam({ ...joinTeamDraft(), tab: 'code', inviteCode: 'AB12' })).toBeNull();
  });

  it('sends only the active tab', () => {
    expect(joinTeamBody({ tab: 'browse', teamId: 't1', inviteCode: 'X', accountId: '' })).toEqual({ teamId: 't1', inviteCode: null, accountId: null });
    expect(joinTeamBody({ tab: 'code', teamId: 't1', inviteCode: ' AB12 ', accountId: 'a' })).toEqual({ teamId: null, inviteCode: 'AB12', accountId: 'a' });
  });
});
