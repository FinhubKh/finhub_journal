import { describe, expect, it } from 'vitest';
import {
  LEADERBOARD_MODES,
  LEADERBOARD_SORTS,
  formatLeaderboardPf,
  leaderboardEmptyCopy,
  leaderboardLoadingLabel,
  leaderboardSubtitle,
  pfSortValue,
  rankLeaderboard,
} from './leaderboardView.js';

const ENTRIES = [
  { accountId: 'a', totalPnl: 500, pnlDenomination: 'usd', winRate: 60, profitFactor: 1.5, tradeCount: 10, riskEligible: true },
  { accountId: 'b', totalPnl: 80000, pnlDenomination: 'cent', winRate: 70, profitFactor: Infinity, tradeCount: 8, riskEligible: false },
  { accountId: 'c', totalPnl: 500, pnlDenomination: 'usd', winRate: 60, profitFactor: null, tradeCount: 20, riskEligible: true },
];

describe('constants', () => {
  it('lists modes and sorts', () => {
    expect(LEADERBOARD_MODES.map((m) => m.id)).toEqual(['global']); // siac/teams hidden while flags are false
    expect(LEADERBOARD_SORTS.map((s) => s.id)).toEqual(['pnl', 'wr', 'pf']);
  });
});

describe('formatLeaderboardPf / pfSortValue', () => {
  it('formats infinity, missing and numbers', () => {
    expect(formatLeaderboardPf(Infinity)).toBe('∞');
    expect(formatLeaderboardPf(null)).toBe('—');
    expect(formatLeaderboardPf(Number.NaN)).toBe('—');
    expect(formatLeaderboardPf(1.234)).toBe('1.23');
  });

  it('sorts infinity first and missing last', () => {
    expect(pfSortValue(Infinity)).toBe(Number.POSITIVE_INFINITY);
    expect(pfSortValue(undefined)).toBe(Number.NEGATIVE_INFINITY);
    expect(pfSortValue('2')).toBe(2);
  });
});

describe('rankLeaderboard', () => {
  it('ranks by USD PnL (cents converted), then trade count', () => {
    // b = 80000¢ = $800; a and c tie on $500, c has more trades.
    const ranked = rankLeaderboard(ENTRIES, { sort: 'pnl' });
    expect(ranked.map((e) => e.accountId)).toEqual(['b', 'c', 'a']);
    expect(ranked.map((e) => e.displayRank)).toEqual([1, 2, 3]);
  });

  it('ranks by win rate, then USD PnL', () => {
    expect(rankLeaderboard(ENTRIES, { sort: 'wr' }).map((e) => e.accountId)).toEqual(['b', 'a', 'c']);
  });

  it('ranks by profit factor with infinity first and missing last', () => {
    expect(rankLeaderboard(ENTRIES, { sort: 'pf' }).map((e) => e.accountId)).toEqual(['b', 'a', 'c']);
  });

  it('keeps only SIAC-eligible entries in SIAC mode, renumbered', () => {
    const ranked = rankLeaderboard(ENTRIES, { sort: 'pnl', siacOnly: true });
    expect(ranked.map((e) => [e.accountId, e.displayRank])).toEqual([['c', 1], ['a', 2]]);
  });

  it('does not mutate and copes with no entries', () => {
    const input = [...ENTRIES];
    rankLeaderboard(input, { sort: 'wr' });
    expect(input.map((e) => e.accountId)).toEqual(['a', 'b', 'c']);
    expect(rankLeaderboard(undefined)).toEqual([]);
  });
});

describe('copy', () => {
  it('words the subtitle per mode', () => {
    expect(leaderboardSubtitle('teams')).toBe('Clan battleground! Teams ranked by combined total PnL across all team members.');
    expect(leaderboardSubtitle('siac')).toBe('Only SIAC-eligible published accounts — ranked among traders who pass the checklist.');
    expect(leaderboardSubtitle('global')).toBe('Rankings of published trading accounts. Open any profile to view performance stats.');
  });

  it('words the empty state', () => {
    expect(leaderboardEmptyCopy(true)).toEqual({
      title: 'No SIAC-eligible published accounts yet.',
      hint: 'Publish an account that passes the Master / EA checklist to appear here.',
    });
    expect(leaderboardEmptyCopy(false)).toEqual({
      title: 'No published accounts qualify yet.',
      hint: 'Publish an account with enough trades to appear here.',
    });
  });

  it('words the loading label', () => {
    expect(leaderboardLoadingLabel('teams')).toBe('Loading teams…');
    expect(leaderboardLoadingLabel('siac')).toBe('Loading SIAC rankings…');
    expect(leaderboardLoadingLabel('global')).toBe('Loading traders…');
  });
});
