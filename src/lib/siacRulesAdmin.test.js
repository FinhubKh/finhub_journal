import { describe, expect, it } from 'vitest';
import { DEFAULT_SIAC_CONFIG, mergeSiacConfig } from './riskEligibility.js';
import {
  BUILTIN_RULES,
  METRIC_SELECT_OPTIONS,
  appendFormulaVar,
  applyBuiltinLimit,
  applyRuleMetric,
  applyRuleTemplate,
  buildCustomRule,
  builtinRuleView,
  customRuleView,
  defaultLimitInput,
  emptyRuleForm,
  enabledFromStatus,
  existingRuleTypes,
  inputToPct,
  newCustomId,
  pctToInput,
  ruleFormHints,
  ruleFormPreview,
  ruleTemplates,
  siacSavePayload,
  siacUpdatedLabel,
  statusFromEnabled,
  trackLabel,
} from './siacRulesAdmin.js';

const form = (patch) => ({ ...emptyRuleForm(), ...patch });

describe('basics', () => {
  it('lists the seven built-in rules', () => {
    expect(BUILTIN_RULES.map((r) => r.name)).toEqual([
      'Trading history', 'Max daily loss', 'Max overall loss', 'Max drawdown', 'Risk per trade', 'Losing streak', 'Performance report',
    ]);
  });

  it('converts status and percents', () => {
    expect(statusFromEnabled(false)).toBe('close');
    expect(statusFromEnabled(undefined)).toBe('active');
    expect(enabledFromStatus('close')).toBe(false);
    expect(enabledFromStatus('active')).toBe(true);
    expect(pctToInput(0.015)).toBe('1.5');
    expect(pctToInput('x')).toBe('');
    expect(inputToPct('2.5')).toBe(0.025);
    expect(inputToPct('0')).toBeNull();
    expect(inputToPct('0', { allowZero: true })).toBe(0);
    expect(inputToPct('1001')).toBeNull();
    expect(trackLabel('ea')).toBe('EA only');
    expect(trackLabel('odd')).toBe('odd');
  });

  it('labels the metric picker by group', () => {
    expect(METRIC_SELECT_OPTIONS.find((o) => o.value === 'max_dd_pct').label).toBe('Risk · Max drawdown (%)');
    expect(METRIC_SELECT_OPTIONS.find((o) => o.value === 'guideline').label).toBe('Guideline (display only)');
    expect(newCustomId()).toMatch(/^custom_[\w-]+$/);
  });
});

describe('the Add rule form', () => {
  it('offers templates for every scored metric and the types in use', () => {
    const types = existingRuleTypes([
      { type_name: 'Weekly loss', metric: 'daily_loss_pct' },
      { type_name: 'Weekly loss', metric: 'guideline' },
      { type_name: ' ', metric: 'guideline' },
      { type_name: 'Audit', metric: undefined },
    ]);
    expect(types).toEqual([{ name: 'Audit', metric: 'guideline' }, { name: 'Weekly loss', metric: 'daily_loss_pct' }]);
    const templates = ruleTemplates(types);
    expect(templates[0]).toEqual({ key: 'metric:history_days', name: 'Trading history', metric: 'history_days' });
    expect(templates.some((t) => t.metric === 'guideline' && t.key.startsWith('metric:'))).toBe(false);
    expect(templates.at(-1)).toEqual({ key: 'custom:Weekly loss', name: 'Weekly loss', metric: 'daily_loss_pct' });
  });

  it('applies a template or a metric with its defaults', () => {
    expect(applyRuleTemplate(form({ limitText: 'x' }), { name: 'Win rate', metric: 'win_rate' })).toMatchObject({
      name: 'Win rate', metric: 'win_rate', operator: 'gte', limitInput: '50', limitText: '', formula: '',
    });
    expect(applyRuleMetric(form(), 'losing_streak')).toMatchObject({ name: 'Losing streak', operator: 'lte', limitInput: '3' });
    expect(applyRuleMetric(form({ name: 'Mine' }), 'formula')).toMatchObject({ name: 'Mine', formula: 'win_rate * 100', limitInput: '1' });
    expect(applyRuleMetric(form({ formula: 'wins' }), 'formula').formula).toBe('wins');
    expect(applyRuleMetric(form({ name: 'Note' }), 'guideline')).toMatchObject({ limitInput: '', formula: '' });
    expect(defaultLimitInput('daily_loss_pct')).toBe('1');
    expect(appendFormulaVar(form({ formula: ' wins ' }), 'losses').formula).toBe('wins losses');
    expect(appendFormulaVar(form(), 'wins').formula).toBe('wins');
  });

  it('describes the chosen metric', () => {
    expect(ruleFormHints(form())).toMatchObject({ scored: false, showOperator: false, limitLabel: 'Limit' });
    expect(ruleFormHints(form({ metric: 'win_rate' }))).toMatchObject({ scored: true, showOperator: true, limitLabel: 'Threshold', unit: '%', min: 0, step: 0.01, placeholder: '50' });
    expect(ruleFormHints(form({ metric: 'risk_per_trade_pct' }))).toMatchObject({ showOperator: false, specialHint: 'Fails if any trade risks more than this %.' });
    expect(ruleFormHints(form({ metric: 'formula' }))).toMatchObject({ isFormula: true, showOperator: true, min: undefined, step: 0.1, placeholder: '55' });
    expect(ruleFormHints(form({ metric: 'profit_factor' }))).toMatchObject({ min: 0.01, step: 0.1, placeholder: '1.2', unit: 'PF' });
  });

  it('previews the rule', () => {
    expect(ruleFormPreview(form())).toEqual({ name: 'New rule', track: 'Master + EA', limit: 'Guideline', active: true, status: 'Active' });
    expect(ruleFormPreview(form({ metric: 'win_rate', limitInput: '55', operator: 'gte' })).limit).toBe('At least 55%');
    expect(ruleFormPreview(form({ metric: 'trade_count', limitInput: '', operator: 'lte' })).limit).toBe('At most — trades');
    expect(ruleFormPreview(form({ metric: 'formula', formula: 'wins', limitInput: '3', operator: 'lte' })).limit).toBe('wins ≤ 3');
    expect(ruleFormPreview(form({ enabled: false, tracks: 'ea' }))).toMatchObject({ track: 'EA only', active: false, status: 'Close' });
  });

  it('checks the form in the classic order', () => {
    expect(buildCustomRule(form())).toEqual({ error: 'Rule name is required.' });
    expect(buildCustomRule(form({ name: 'F', metric: 'formula', formula: '' })).error).toBe('Formula is required.');
    expect(buildCustomRule(form({ name: 'F', metric: 'formula', formula: 'wins', limitInput: 'x' })).error).toBe('Enter a valid threshold number.');
    expect(buildCustomRule(form({ name: 'P', metric: 'max_dd_pct', limitInput: '0' })).error).toBe('Enter a valid percentage limit.');
    expect(buildCustomRule(form({ name: 'I', metric: 'trade_count', limitInput: '0' })).error).toBe('Enter a valid limit (1 or higher).');
    expect(buildCustomRule(form({ name: 'N', metric: 'profit_factor', limitInput: '0' })).error).toBe('Enter a valid number (greater than 0).');
  });

  it('builds the rule', () => {
    const { rule } = buildCustomRule(form({ name: ' Win rate ', metric: 'win_rate', limitInput: '0', operator: 'lte', tracks: 'master' }));
    expect(rule).toMatchObject({
      type_name: 'Win rate', label: 'Win rate', enabled: true, tracks: 'master', metric: 'win_rate', operator: 'lte', limit: 0, limit_text: '', formula: '',
    });
    expect(rule.id).toMatch(/^custom_/);
    expect(buildCustomRule(form({ name: 'Streak', metric: 'losing_streak', limitInput: '4', operator: 'gte' })).rule).toMatchObject({ operator: 'lte', limit: 4 });
    expect(buildCustomRule(form({ name: 'Note', limitText: ' read me ', enabled: false })).rule).toMatchObject({ metric: 'guideline', limit: null, limit_text: 'read me', enabled: false });
    expect(buildCustomRule(form({ name: 'F', metric: 'formula', formula: ' wins * 2 ', limitInput: '4' })).rule).toMatchObject({ formula: 'wins * 2', limit: 4 });
  });
});

describe('rule rows', () => {
  const draft = mergeSiacConfig({ ...DEFAULT_SIAC_CONFIG, daily_loss_max_pct: 0.015, enabled_rules: { history_6m: false }, rule_labels: { history_6m: '' } });

  it('shows the built-in rules', () => {
    expect(builtinRuleView(BUILTIN_RULES[0], draft)).toEqual({ enabled: false, label: '', limitInput: '182' });
    expect(builtinRuleView(BUILTIN_RULES[1], draft)).toEqual({ enabled: true, label: 'Max daily loss ≤ 1%', limitInput: '1.5' });
    expect(builtinRuleView(BUILTIN_RULES[6], draft).limitInput).toBe('');
  });

  it('shows the custom rules', () => {
    expect(customRuleView({ type_name: '', metric: 'max_dd_pct', operator: 'lte', limit: 0.08, tracks: 'ea', enabled: true })).toEqual({
      typeName: 'Max drawdown (%)', hint: 'Custom · Max drawdown (%) · At most', limit: '≤ 8%', enabled: true, track: 'EA only',
    });
    expect(customRuleView({ type_name: 'Breach', metric: 'risk_per_trade_pct', operator: 'lte', limit: 0.01 })).toMatchObject({ hint: 'Custom · Risk per trade (%)', limit: '1%' });
    expect(customRuleView({ type_name: 'F', metric: 'formula', operator: 'gte', limit: 2, formula: 'wins' })).toMatchObject({ hint: 'Custom · Custom formula · At least · wins', limit: 'wins ≥ 2' });
    expect(customRuleView({ type_name: 'PF', metric: 'profit_factor', operator: 'gte', limit: 1.3 }).limit).toBe('≥ 1.3 PF');
    expect(customRuleView({ type_name: 'S', metric: 'losing_streak', operator: 'lte', limit: 3 }).limit).toBe('3 losses');
    expect(customRuleView({ type_name: 'G', metric: 'guideline', limit_text: '', enabled: false })).toMatchObject({ limit: '—', enabled: false });
  });

  it('applies only valid built-in limits', () => {
    expect(applyBuiltinLimit(draft, 'daily_loss_max_pct', 'pct', '0.5').daily_loss_max_pct).toBe(0.005);
    expect(applyBuiltinLimit(draft, 'daily_loss_max_pct', 'pct', '')).toBe(draft);
    expect(applyBuiltinLimit(draft, 'daily_loss_max_pct', 'pct', '0')).toBe(draft);
    expect(applyBuiltinLimit(draft, 'losing_streak_max', 'int', '5').losing_streak_max).toBe(5);
    expect(applyBuiltinLimit(draft, 'losing_streak_max', 'int', '0')).toBe(draft);
  });

  it('labels the last update', () => {
    expect(siacUpdatedLabel({ updated_at: null })).toBe('');
    expect(siacUpdatedLabel({ updated_at: '2026-03-04T05:06:07Z' })).toBe(`Last updated ${new Date('2026-03-04T05:06:07Z').toLocaleString()}`);
  });
});

describe('siacSavePayload', () => {
  it('sends the thresholds and cleaned custom rules', () => {
    const draft = {
      ...mergeSiacConfig(null),
      custom_rules: [
        { id: 7, type_name: '', label: '  ', enabled: undefined, tracks: 'odd', metric: 'guideline', operator: 'x', limit: 4, limit_text: ' note ', formula: 'ignored' },
        { id: 'c2', type_name: 'F ', label: 'F', tracks: 'ea', metric: 'formula', operator: 'lte', limit: '3', formula: ' wins ' },
      ],
    };
    const payload = siacSavePayload(draft);
    expect(Object.keys(payload)).toEqual([
      'history_days_min', 'daily_loss_max_pct', 'overall_loss_max_pct', 'max_dd_max_pct', 'risk_per_trade_max_pct',
      'losing_streak_max', 'enabled_rules', 'rule_labels', 'custom_rules',
    ]);
    expect(payload.custom_rules).toEqual([
      { id: '7', type_name: '', label: 'Custom rule', enabled: true, tracks: 'both', metric: 'guideline', operator: 'gte', limit: null, limit_text: 'note', formula: '' },
      { id: 'c2', type_name: 'F', label: 'F', enabled: true, tracks: 'ea', metric: 'formula', operator: 'lte', limit: 3, limit_text: '', formula: 'wins' },
    ]);
  });

  it('names the rule with a bad formula', () => {
    const draft = { ...mergeSiacConfig(null), custom_rules: [{ id: 'c', label: 'Edge', metric: 'formula', formula: 'wins +' }] };
    expect(() => siacSavePayload(draft)).toThrow(/^Edge: /);
  });
});
