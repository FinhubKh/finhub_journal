import { describe, expect, it } from 'vitest';
import { DEFAULT_SIAC_CONFIG, RISK_RULE_IDS, evaluateRiskEligibility, mergeSiacConfig } from './riskEligibility.js';
import {
  SIAC_COPY,
  nextRiskTrack,
  riskTrackToast,
  siacEligibilityView,
  siacPortfolioRows,
  siacRefreshKey,
  siacRefreshTargets,
  siacRuleCounts,
  siacRuleRows,
  siacStatusBadge,
  siacStatusKey,
} from './siacView.js';

const config = mergeSiacConfig(DEFAULT_SIAC_CONFIG);
const checked = {
  id: 'a',
  name: 'Gold',
  risk_track: 'master',
  risk_checked_at: '2026-11-01T00:00:00Z',
  risk_failed_rules: [RISK_RULE_IDS.HISTORY],
  risk_metrics: { history_days: 30, max_daily_loss_pct: 0.004, max_overall_loss_pct: 0.02, max_dd_pct: 0.03, risk_per_trade_breaches: 0, losing_streak_3: false },
};

describe('status', () => {
  it('normalises the key and gives only Eligible the accent', () => {
    expect(siacStatusKey('eligible')).toBe('eligible');
    expect(siacStatusKey('weird')).toBe('unconfigured');
    expect(siacStatusBadge('eligible')).toEqual({ label: 'Eligible', tone: 'accent' });
    expect(siacStatusBadge('not_eligible')).toEqual({ label: 'Open items', tone: 'neutral' });
    expect(siacStatusBadge(undefined)).toEqual({ label: 'Not set', tone: 'neutral' });
  });
});

describe('siacEligibilityView', () => {
  it('is unconfigured without a track', () => {
    expect(siacEligibilityView({ account: { id: 'a' }, config })).toEqual({ status: 'unconfigured', rules: [], awaitingMetrics: false });
    expect(siacEligibilityView({ account: null, config }).status).toBe('unconfigured');
  });

  it('waits for the first stored snapshot', () => {
    expect(siacEligibilityView({ account: { id: 'a', risk_track: 'ea' }, config })).toEqual({
      status: 'not_eligible', rules: [], awaitingMetrics: true,
    });
  });

  it('reads the stored snapshot', () => {
    const view = siacEligibilityView({ account: checked, config });
    expect(view.status).toBe('needs_history');
    expect(view.awaitingMetrics).toBe(false);
    expect(view.rules.map((r) => [r.id, r.pass])).toEqual([
      [RISK_RULE_IDS.HISTORY, false],
      [RISK_RULE_IDS.DAILY, true],
      [RISK_RULE_IDS.OVERALL, true],
      [RISK_RULE_IDS.DD, true],
      [RISK_RULE_IDS.RISK_TRADE, true],
      [RISK_RULE_IDS.STREAK, true],
    ]);
  });

  it('evaluates trades when it gets them', () => {
    const trades = [{ date: '2026-01-01', pnl_usd: 5 }];
    const view = siacEligibilityView({ account: checked, trades, daily: [], maxDd: 0, config });
    expect(view).toEqual({
      status: 'needs_history',
      rules: evaluateRiskEligibility({ account: checked, trades, daily: [], maxDd: 0, config }).rules,
      awaitingMetrics: false,
    });
    expect(view.rules.length).toBeGreaterThan(0);
  });
});

describe('checklist rows', () => {
  it('titles, formats and counts the rules', () => {
    const rows = siacRuleRows(siacEligibilityView({ account: checked, config }).rules, { [RISK_RULE_IDS.DAILY]: 'Daily ≤ 1%' });
    expect(rows[0]).toEqual({
      id: RISK_RULE_IDS.HISTORY, title: 'Trading history ≥ 6 months', met: false, actual: '30 days (~1.0 mo)', limit: '≥ 182 days',
    });
    expect(rows[1]).toMatchObject({ title: 'Daily ≤ 1%', met: true, actual: '0.40%', limit: '≤ 1.00%' });
    expect(siacRuleCounts(rows)).toEqual({ passed: 5, open: 1 });
  });

  it('prefers a custom label and falls back to the id', () => {
    expect(siacRuleRows([{ id: 'x', label: 'Custom', pass: true, guideline: true, limitText: 'Be nice' }])[0]).toEqual({
      id: 'x', title: 'Custom', met: true, actual: 'Guideline', limit: 'Be nice',
    });
    expect(siacRuleRows([{ id: 'mystery', pass: false, actual: 3, limit: 4 }])[0].title).toBe('mystery');
    expect(siacRuleRows(null)).toEqual([]);
  });
});

describe('track changes', () => {
  it('returns the value to save, or undefined for no change', () => {
    expect(nextRiskTrack('ea', { risk_track: 'master' })).toBe('ea');
    expect(nextRiskTrack('', { risk_track: 'master' })).toBeNull();
    expect(nextRiskTrack('master', { risk_track: 'MASTER' })).toBeUndefined();
    expect(nextRiskTrack('', {})).toBeUndefined();
  });

  it('words the toast', () => {
    expect(riskTrackToast('ea')).toBe('Risk track set to EA / ATS');
    expect(riskTrackToast(null)).toBe('Risk track cleared');
  });
});

describe('portfolio', () => {
  it('sorts by name with status and track', () => {
    const rows = siacPortfolioRows([{ id: 'b', name: 'beta' }, { id: 'a', name: 'Alpha', risk_track: 'ea', risk_eligible: true }]);
    expect(rows.map((r) => [r.account.id, r.status, r.track])).toEqual([
      ['a', 'eligible', 'EA / ATS'],
      ['b', 'unconfigured', 'Not set'],
    ]);
    expect(siacPortfolioRows(undefined)).toEqual([]);
  });

  it('finds accounts to refresh and keys them', () => {
    const fresh = { id: 'n', risk_track: 'master' };
    expect(siacRefreshTargets([checked, fresh, null, { id: 'u' }])).toEqual([fresh]);
    expect(siacRefreshKey([checked, null, fresh])).toBe('a:master:2026-11-01T00:00:00Z|n:master:');
    expect(siacRefreshKey(undefined)).toBe('');
  });

  it('keeps the classic copy', () => {
    expect(SIAC_COPY.footnote).toBe('Auto-checked from journal history. Operational EA controls are not verified in v1.');
  });
});
