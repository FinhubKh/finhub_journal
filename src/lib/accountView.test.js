import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_FALLBACK_COLOR,
  REGENERATE_PROMPT,
  accountColor,
  accountInitial,
  accountLimitPrompt,
  accountSummary,
  publishPrompt,
  removeAccountPrompt,
  sharingText,
  siacBadge,
} from './accountView.js';

describe('accountColor', () => {
  it('uses the account colour or the violet fallback', () => {
    expect(accountColor({ color: '#123456' })).toBe('#123456');
    expect(accountColor({})).toBe(ACCOUNT_FALLBACK_COLOR);
    expect(accountColor(null)).toBe('#7c3aed');
  });
});

describe('accountInitial', () => {
  it('takes the first letter, upper-cased', () => {
    expect(accountInitial('  gold fund ')).toBe('G');
    expect(accountInitial('')).toBe('?');
    expect(accountInitial(undefined)).toBe('?');
  });
});

describe('accountSummary', () => {
  const account = { account_type: 'prop', pnl_denomination: 'cent', platform: 'mt4' };

  it('joins type and currency', () => {
    expect(accountSummary(account)).toBe('Prop / Challenge · Cent account');
  });

  it('adds the platform on request', () => {
    expect(accountSummary(account, { platform: true })).toBe('Prop / Challenge · Cent account · MetaTrader 4');
  });
});

describe('siacBadge', () => {
  it('is neutral until eligible', () => {
    expect(siacBadge({})).toEqual({ status: 'unconfigured', label: 'Not set', tone: 'neutral' });
    expect(siacBadge({ risk_track: 'master', risk_eligible: true })).toEqual({
      status: 'eligible',
      label: 'Eligible',
      tone: 'accent',
    });
  });
});

describe('prompts', () => {
  it('words the limit notice', () => {
    expect(accountLimitPrompt(2)).toEqual({
      title: 'Account limit reached',
      message: 'You can create at most 2 trading accounts. Delete an existing account to add a new one.',
      confirmLabel: 'Got it',
    });
  });

  it('words the remove confirm', () => {
    expect(removeAccountPrompt({ name: 'Gold' })).toEqual({
      title: 'Remove "Gold"?',
      message: 'All synced trades for this account will be permanently deleted, and its investor login will be removed.',
      confirmLabel: 'Remove account',
    });
  });

  it('words publish and unpublish', () => {
    expect(publishPrompt({ name: 'Gold' }, true)).toEqual({
      title: 'Publish "Gold"?',
      message: 'Anyone with the link can view stats and trade history (notes stay private).',
      confirmLabel: 'Publish',
    });
    expect(publishPrompt({ name: 'Gold' }, false)).toEqual({
      title: 'Unpublish "Gold"?',
      message: 'The public link and leaderboard listing will stop working until you publish again.',
      confirmLabel: 'Unpublish',
    });
  });

  it('words regenerate and the sharing note', () => {
    expect(REGENERATE_PROMPT).toEqual({
      title: 'Regenerate share link?',
      message: 'The current public URL will stop working immediately.',
      confirmLabel: 'Regenerate',
    });
    expect(sharingText(true)).toBe('Anyone with the link can view stats and trade history. Notes stay private.');
    expect(sharingText(false)).toBe('Only you can see this account. Publish to share a read-only link.');
  });
});
