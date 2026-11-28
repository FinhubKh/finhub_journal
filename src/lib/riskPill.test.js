import { describe, expect, it } from 'vitest';
import { riskStatusPillLabel, splitPillText } from './riskPill.js';

describe('riskStatusPillLabel', () => {
  it('asks for a track first', () => {
    expect(riskStatusPillLabel({})).toEqual({ tone: 'unconfigured', text: 'Set track' });
    expect(riskStatusPillLabel(null)).toEqual({ tone: 'unconfigured', text: 'Set track' });
  });

  it('reports eligibility', () => {
    expect(riskStatusPillLabel({ risk_track: 'master', risk_eligible: true })).toEqual({ tone: 'eligible', text: 'Master · Eligible' });
  });

  it('reports missing history before open items', () => {
    expect(riskStatusPillLabel({ risk_track: 'ea', risk_failed_rules: ['history_6m', 'max_dd_10pct'] }))
      .toEqual({ tone: 'needs_history', text: 'Building history' });
  });

  it('counts open items', () => {
    expect(riskStatusPillLabel({ risk_track: 'ea', risk_failed_rules: ['max_dd_10pct'] })).toEqual({ tone: 'not_eligible', text: 'EA · 1 open' });
    expect(riskStatusPillLabel({ risk_track: 'master', risk_failed_rules: ['a', 'b'] })).toEqual({ tone: 'not_eligible', text: 'Master · 2 open' });
    expect(riskStatusPillLabel({ risk_track: 'master', risk_failed_rules: null })).toEqual({ tone: 'not_eligible', text: 'Master · 0 open' });
  });
});

describe('splitPillText', () => {
  it('splits on the first separator', () => {
    expect(splitPillText('Master · 2 open')).toEqual(['Master', '2 open']);
    expect(splitPillText('a · b · c')).toEqual(['a', 'b · c']);
    expect(splitPillText('Building history')).toEqual(['Building history', null]);
  });
});
