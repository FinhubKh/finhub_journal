import { toUsdPnl } from './format.js';

import { SIAC_ENABLED } from './siacView.js';
import { TEAMS_ENABLED } from './teams.js';

const ALL_LEADERBOARD_MODES = [
  { id: 'global', label: 'Global' },
  { id: 'siac', label: 'SIAC' },
  { id: 'teams', label: 'Team' },
];

/** Modes shown in the Seg control (SIAC / Team hidden while their flags are false). */
export const LEADERBOARD_MODES = Object.freeze(
  ALL_LEADERBOARD_MODES.filter((m) => {
    if (m.id === 'siac' && !SIAC_ENABLED) return false;
    if (m.id === 'teams' && !TEAMS_ENABLED) return false;
    return true;
  }),
);

export const LEADERBOARD_SORTS = Object.freeze([
  { id: 'pnl', label: 'Net PnL' },
  { id: 'wr', label: 'Win rate' },
  { id: 'pf', label: 'Profit factor' },
]);

export function formatLeaderboardPf(v) {
  if (v === Infinity) return '∞';
  if (v == null || Number.isNaN(v)) return '—';
  return Number(v).toFixed(2);
}

export function pfSortValue(v) {
  if (v === Infinity) return Number.POSITIVE_INFINITY;
  if (v == null || Number.isNaN(v)) return Number.NEGATIVE_INFINITY;
  return Number(v);
}

/**
 * Global / SIAC entries, sorted and numbered (displayRank from 1).
 * PnL compares in USD so cent accounts rank fairly; ties fall back as classic did.
 */
export function rankLeaderboard(entries, { sort = 'pnl', siacOnly = false } = {}) {
  const pnlUsd = (e) => toUsdPnl(e.totalPnl, e.pnlDenomination);
  let list = [...(entries || [])];
  if (siacOnly) list = list.filter((e) => e.riskEligible);
  if (sort === 'wr') {
    list.sort((a, b) => b.winRate - a.winRate || pnlUsd(b) - pnlUsd(a));
  } else if (sort === 'pf') {
    list.sort((a, b) => pfSortValue(b.profitFactor) - pfSortValue(a.profitFactor) || pnlUsd(b) - pnlUsd(a));
  } else {
    list.sort((a, b) => pnlUsd(b) - pnlUsd(a) || b.tradeCount - a.tradeCount);
  }
  return list.map((e, i) => ({ ...e, displayRank: i + 1 }));
}

export function leaderboardSubtitle(mode) {
  if (mode === 'teams') return 'Clan battleground! Teams ranked by combined total PnL across all team members.';
  if (mode === 'siac') return 'Only SIAC-eligible published accounts — ranked among traders who pass the checklist.';
  return 'Rankings of published trading accounts. Open any profile to view performance stats.';
}

export function leaderboardEmptyCopy(siacMode) {
  return siacMode
    ? {
      title: 'No SIAC-eligible published accounts yet.',
      hint: 'Publish an account that passes the Master / EA checklist to appear here.',
    }
    : {
      title: 'No published accounts qualify yet.',
      hint: 'Publish an account with enough trades to appear here.',
    };
}

export function leaderboardLoadingLabel(mode) {
  if (mode === 'teams') return 'Loading teams…';
  if (mode === 'siac') return 'Loading SIAC rankings…';
  return 'Loading traders…';
}
