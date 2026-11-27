import { ACCOUNT_COLORS, accountTypeLabel } from './accounts.js';
import { fmtPnlStrict, toUsdPnl } from './format.js';

/** Pure team logic shared by the classic and v2 team modals: details, forms, RPC errors. */

export const TEAM_DEFAULT_COLOR = '#7c3aed';
export const TEAM_NAME_MAX = 30;
export const TEAM_TAG_MAX = 5;
export const TEAM_DESCRIPTION_MAX = 150;

export const TEAM_DETAILS_COPY = Object.freeze({
  loadError: 'Could not load team details.',
  notFound: 'Team not found.',
  loading: 'Loading member data…',
  empty: 'No members in this team yet.',
  noAccount: 'No account linked',
});

export const TEAM_FORM_COPY = Object.freeze({
  createFailed: 'Failed to create team.',
  joinFailed: 'Failed to join team.',
  pickTeam: 'Please select a team to join.',
  enterCode: 'Please enter a team invite code.',
});

export const JOIN_TEAM_TABS = Object.freeze([
  { id: 'browse', label: 'Browse teams' },
  { id: 'code', label: 'Use invite code' },
]);

const COLOR_NAMES = {
  '#7c3aed': 'Violet',
  '#2563eb': 'Blue',
  '#059669': 'Green',
  '#d97706': 'Amber',
  '#db2777': 'Pink',
  '#0891b2': 'Cyan',
  '#4f46e5': 'Indigo',
  '#dc2626': 'Red',
};

/** Team colour choices (the account colours), each with a name for screen readers. */
export function teamColorOptions(colors = ACCOUNT_COLORS) {
  return colors.map((value) => ({ value, label: COLOR_NAMES[value.toLowerCase()] || value }));
}

/**
 * Message of a failed RPC from its raw body: PostgREST's JSON `message`, else the raw text.
 * Empty when there is no body, so callers fall back to their own wording.
 */
export function rpcErrorMessage(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === 'object' && body.message) return String(body.message);
  } catch {
    // Not JSON: the text is the message.
  }
  return raw;
}

/** Totals over a team's members. PnL is summed in USD, so cent accounts count fairly. */
export function teamSummary(members) {
  const list = members || [];
  const totalPnlUsd = list.reduce((sum, m) => sum + toUsdPnl(m.totalPnl || 0, m.pnlDenomination), 0);
  const totalTrades = list.reduce((sum, m) => sum + (m.tradeCount || 0), 0);
  const totalWins = list.reduce((sum, m) => sum + (m.wins || 0), 0);
  return {
    memberCount: list.length,
    totalTrades,
    avgWinRate: totalTrades > 0 ? Math.round((totalWins / totalTrades) * 100) : 0,
    pnlLabel: fmtPnlStrict(totalPnlUsd),
    pnlTone: totalPnlUsd >= 0 ? 'good' : 'bad',
  };
}

/** One member row of the team details table. */
export function teamMemberView(m) {
  return {
    key: m.memberId,
    rank: m.rank,
    displayName: m.displayName,
    isLeader: m.role === 'leader',
    accountName: m.accountName || '',
    accountType: m.accountName ? accountTypeLabel(m.accountType) : '',
    winRate: m.winRate,
    tradeCount: m.tradeCount,
    pnlLabel: fmtPnlStrict(m.totalPnl, m.pnlDenomination),
    pnlTone: m.totalPnl >= 0 ? 'good' : 'bad',
    shareToken: m.shareToken || null,
  };
}

/** Label of the invite-code copy button: 'copied' | 'failed' | null. */
export function inviteCopyLabel(state) {
  if (state === 'copied') return 'Copied!';
  if (state === 'failed') return 'Copy failed';
  return 'Copy';
}

export function teamMemberCountLabel(n) {
  const count = Number(n) || 0;
  return `${count} member${count === 1 ? '' : 's'}`;
}

/** Accounts that can represent the user in a team: published ones only. */
export function publishedTeamAccounts(tradingAccounts) {
  return (tradingAccounts || []).filter((a) => a.is_public);
}

/** Options of the "Representing account" select; '' means no account. */
export function teamAccountOptions(accounts, emptyLabel = '-- Select Published Account --') {
  return [
    { value: '', label: emptyLabel },
    ...(accounts || []).map((a) => ({ value: a.id, label: a.account_type ? `${a.name} (${accountTypeLabel(a.account_type)})` : a.name })),
  ];
}

export function createTeamDraft() {
  return { name: '', tag: '', description: '', color: TEAM_DEFAULT_COLOR, accountId: '' };
}

/** Tags and invite codes are typed in capitals. */
export function upperInput(value) {
  return String(value ?? '').toUpperCase();
}

export function createTeamBody(draft) {
  return {
    name: draft.name.trim(),
    tag: draft.tag.trim().toUpperCase(),
    description: draft.description.trim(),
    color: draft.color,
    accountId: draft.accountId || null,
  };
}

export function joinTeamDraft() {
  return { tab: 'browse', teamId: '', inviteCode: '', accountId: '' };
}

/** The classic join checks, in order. Returns the message, or null when the draft can be sent. */
export function validateJoinTeam(draft) {
  if (draft.tab === 'browse' && !draft.teamId) return TEAM_FORM_COPY.pickTeam;
  if (draft.tab === 'code' && !draft.inviteCode.trim()) return TEAM_FORM_COPY.enterCode;
  return null;
}

export function joinTeamBody(draft) {
  return {
    teamId: draft.tab === 'browse' ? draft.teamId : null,
    inviteCode: draft.tab === 'code' ? draft.inviteCode.trim() : null,
    accountId: draft.accountId || null,
  };
}
