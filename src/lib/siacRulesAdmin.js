import { RISK_RULE_IDS, customMetricOptions } from './riskEligibility.js';
import { formulaVarOptions, validateFormula } from './siacFormula.js';

/** Admin editor for the SIAC rule config: built-in rules, custom rules, the "Add rule" form, the save payload. */

export const BUILTIN_RULES = [
  { id: RISK_RULE_IDS.HISTORY, name: 'Trading history', field: 'history_days_min', fieldKind: 'int', unit: 'days', tracks: 'both' },
  { id: RISK_RULE_IDS.DAILY, name: 'Max daily loss', field: 'daily_loss_max_pct', fieldKind: 'pct', unit: '%', tracks: 'both' },
  { id: RISK_RULE_IDS.OVERALL, name: 'Max overall loss', field: 'overall_loss_max_pct', fieldKind: 'pct', unit: '%', tracks: 'both' },
  { id: RISK_RULE_IDS.DD, name: 'Max drawdown', field: 'max_dd_max_pct', fieldKind: 'pct', unit: '%', tracks: 'both' },
  { id: RISK_RULE_IDS.RISK_TRADE, name: 'Risk per trade', field: 'risk_per_trade_max_pct', fieldKind: 'pct', unit: '%', tracks: 'both' },
  { id: RISK_RULE_IDS.STREAK, name: 'Losing streak', field: 'losing_streak_max', fieldKind: 'int', unit: 'losses', tracks: 'master' },
  { id: RISK_RULE_IDS.PERF, name: 'Performance report', field: null, fieldKind: null, unit: null, tracks: 'ea' },
];

export const METRIC_OPTIONS = customMetricOptions();
export const FORMULA_VAR_OPTIONS = formulaVarOptions();

export const TRACK_OPTIONS = [
  { value: 'both', label: 'Master + EA' },
  { value: 'master', label: 'Master only' },
  { value: 'ea', label: 'EA only' },
];

export const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'close', label: 'Close' },
];

/** "Applies to" in the Add rule form (shorter than TRACK_OPTIONS). */
export const RULE_TRACK_CHOICES = [
  { value: 'both', label: 'Both' },
  { value: 'master', label: 'Master' },
  { value: 'ea', label: 'EA' },
];

export const OPERATOR_CHOICES = [
  { value: 'gte', label: 'At least (≥)' },
  { value: 'lte', label: 'At most (≤)' },
];

export const SIAC_COPY = {
  loading: 'Loading SIAC rules…',
  loadError: 'Could not load SIAC rules.',
  saveError: 'Could not save SIAC rules.',
  saved: 'SIAC rules saved. All tracked accounts were re-scored.',
  saveFailedToast: 'Save failed',
  addIntro: 'Name it, choose how it scores, then set the limit.',
  addFooter: 'Click Save on the rules page after adding.',
  quickStart: 'Quick start — pick a score metric',
  formulaHint: 'Numbers, + − × ÷, parentheses, and metric names only.',
  breachesHint: 'Fails if any trade risks more than this %.',
  streakHint: 'Fails if a losing streak of this length appears.',
};

export function statusFromEnabled(enabled) {
  return enabled === false ? 'close' : 'active';
}

export function enabledFromStatus(status) {
  return status !== 'close';
}

/** A stored fraction (0.01) as the percent text the admin edits ("1"). */
export function pctToInput(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return String(Number((n * 100).toFixed(4)));
}

/** Percent text back to a fraction; null when out of range (0 only with allowZero, at most 1000). */
export function inputToPct(value, { allowZero = false } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (allowZero ? n < 0 : n <= 0) return null;
  if (n > 1000) return null;
  return n / 100;
}

export function operatorLabel(op) {
  return op === 'lte' ? 'At most' : 'At least';
}

function opSymbol(op) {
  return op === 'lte' ? '≤' : '≥';
}

export function trackLabel(value) {
  return TRACK_OPTIONS.find((t) => t.value === value)?.label || value;
}

export function metricLabel(value) {
  return METRIC_OPTIONS.find((m) => m.value === value)?.label || value;
}

/** The metric's definition; unknown metrics read as the last one (guideline). */
export function ruleMeta(metric) {
  return METRIC_OPTIONS.find((m) => m.value === metric) || METRIC_OPTIONS[METRIC_OPTIONS.length - 1];
}

/** "Risk · Max drawdown (%)" for the "How it scores" picker. */
export function metricOptionLabel(opt) {
  if (!opt?.group || opt.value === 'guideline') return opt?.label || '';
  return `${opt.group} · ${opt.label}`;
}

export const METRIC_SELECT_OPTIONS = METRIC_OPTIONS.map((opt) => ({ value: opt.value, label: metricOptionLabel(opt) }));

export function newCustomId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `custom_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `custom_${Date.now().toString(36)}`;
}

export function defaultLimitInput(metric) {
  const meta = METRIC_OPTIONS.find((m) => m.value === metric);
  if (!meta?.kind) return '';
  if (meta.kind === 'pct') return pctToInput(meta.defaultLimit ?? 0.01);
  return String(meta.defaultLimit ?? 1);
}

export function defaultOperator(metric) {
  return METRIC_OPTIONS.find((m) => m.value === metric)?.defaultOp || 'gte';
}

function stripUnit(label) {
  return label.replace(/\s*\([^)]*\)\s*$/, '');
}

export function emptyRuleForm() {
  return {
    name: '',
    tracks: 'both',
    metric: 'guideline',
    operator: 'gte',
    limitInput: '',
    limitText: '',
    formula: '',
    enabled: true,
  };
}

/** Distinct custom rule types already in use (for quick-start chips), sorted by name. */
export function existingRuleTypes(customs) {
  const map = new Map();
  for (const row of customs || []) {
    const name = String(row.type_name || '').trim();
    if (!name || map.has(name)) continue;
    map.set(name, { name, metric: row.metric || 'guideline' });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Quick-start chips: every scored metric, then the custom types in use. */
export function ruleTemplates(existingTypes) {
  return [
    ...METRIC_OPTIONS.filter((m) => m.value !== 'guideline').map((m) => ({
      key: `metric:${m.value}`,
      name: stripUnit(m.label),
      metric: m.value,
    })),
    ...(existingTypes || []).map((t) => ({ key: `custom:${t.name}`, name: t.name, metric: t.metric || 'guideline' })),
  ];
}

function metricDefaults(prev, metric) {
  return {
    metric,
    operator: defaultOperator(metric),
    limitInput: defaultLimitInput(metric),
    limitText: '',
    formula: metric === 'formula' ? (prev.formula || 'win_rate * 100') : '',
  };
}

export function applyRuleTemplate(form, template) {
  return { ...form, name: template.name, ...metricDefaults(form, template.metric) };
}

/** Changing the metric resets the limit; an empty name takes the metric's name. */
export function applyRuleMetric(form, metric) {
  const meta = METRIC_OPTIONS.find((m) => m.value === metric);
  return {
    ...form,
    name: form.name.trim() ? form.name : ((meta ? stripUnit(meta.label) : '') || form.name),
    ...metricDefaults(form, metric),
  };
}

export function appendFormulaVar(form, name) {
  const base = form.formula?.trim() ? `${form.formula.trim()} ` : '';
  return { ...form, formula: `${base}${name}` };
}

function fixedOperator(meta) {
  return meta.special === 'breaches' || meta.special === 'streak';
}

/** How the Add rule form shows the chosen metric. */
export function ruleFormHints(form) {
  const meta = ruleMeta(form.metric);
  const isFormula = form.metric === 'formula';
  const showOperator = Boolean(meta?.kind && !fixedOperator(meta));
  let scoreHint = 'Guideline only — shown on checklists, not auto-scored.';
  if (isFormula) scoreHint = 'Write an expression over journal metrics. Result is compared with Pass when + threshold.';
  else if (meta?.kind) scoreHint = 'Scored from the trader journal. Set Pass when (at least / at most) and the threshold.';
  let min = 1;
  let step = 1;
  let placeholder = '1';
  if (isFormula) {
    min = undefined;
    step = 0.1;
    placeholder = '55';
  } else if (meta.kind === 'pct') {
    min = 0;
    step = 0.01;
    placeholder = '50';
  } else if (meta.kind === 'num') {
    min = 0.01;
    step = 0.1;
    placeholder = '1.2';
  }
  let specialHint = '';
  if (meta.special === 'breaches') specialHint = SIAC_COPY.breachesHint;
  if (meta.special === 'streak') specialHint = SIAC_COPY.streakHint;
  return {
    meta,
    isFormula,
    scored: Boolean(meta?.kind),
    showOperator,
    scoreHint,
    limitLabel: showOperator ? 'Threshold' : 'Limit',
    unit: meta.unit || '',
    min,
    step,
    placeholder,
    specialHint,
  };
}

/** The preview chips under the form. */
export function ruleFormPreview(form) {
  const meta = ruleMeta(form.metric);
  let limit;
  if (!meta?.kind) limit = form.limitText.trim() || 'Guideline';
  else if (form.metric === 'formula') limit = `${form.formula.trim() || '…'} ${opSymbol(form.operator)} ${form.limitInput || '—'}`;
  else if (meta.kind === 'pct') limit = `${operatorLabel(form.operator)} ${form.limitInput || '—'}%`;
  else limit = `${operatorLabel(form.operator)} ${form.limitInput || '—'} ${meta.unit || ''}`.trim();
  const active = form.enabled !== false;
  return {
    name: form.name.trim() || 'New rule',
    track: trackLabel(form.tracks),
    limit,
    active,
    status: active ? 'Active' : 'Close',
  };
}

/** The new custom rule, or { error } with the form's message. */
export function buildCustomRule(form) {
  const name = form.name.trim();
  if (!name) return { error: 'Rule name is required.' };

  const metric = form.metric || 'guideline';
  const meta = ruleMeta(metric);
  const operator = fixedOperator(meta) ? (meta.defaultOp || 'lte') : (form.operator === 'lte' ? 'lte' : 'gte');

  let limit = null;
  let limitText = '';
  let formula = '';
  if (metric === 'formula') {
    const checked = validateFormula(form.formula);
    if (!checked.ok) return { error: checked.error };
    formula = checked.formula;
    const n = Number(form.limitInput);
    if (!Number.isFinite(n)) return { error: 'Enter a valid threshold number.' };
    limit = n;
  } else if (meta.kind === 'pct') {
    limit = inputToPct(form.limitInput, { allowZero: metric === 'win_rate' || metric === 'total_pnl_pct' });
    if (limit == null) return { error: 'Enter a valid percentage limit.' };
  } else if (meta.kind === 'int') {
    const n = Number.parseInt(form.limitInput, 10);
    if (!Number.isFinite(n) || n < 1) return { error: 'Enter a valid limit (1 or higher).' };
    limit = n;
  } else if (meta.kind === 'num') {
    const n = Number(form.limitInput);
    if (!Number.isFinite(n) || n <= 0) return { error: 'Enter a valid number (greater than 0).' };
    limit = n;
  } else {
    limitText = form.limitText.trim();
  }

  return {
    rule: {
      id: newCustomId(),
      type_name: name,
      label: name,
      enabled: form.enabled !== false,
      tracks: form.tracks,
      metric,
      operator,
      limit,
      limit_text: limitText,
      formula,
    },
  };
}

/** A built-in rule row: on/off, display label and the limit as text. */
export function builtinRuleView(rule, draft) {
  let limitInput = '';
  if (rule.field) {
    limitInput = rule.fieldKind === 'pct' ? pctToInput(draft[rule.field]) : String(draft[rule.field] ?? '');
  }
  return {
    enabled: draft.enabled_rules?.[rule.id] !== false,
    label: draft.rule_labels?.[rule.id] || '',
    limitInput,
  };
}

/** A custom rule row: its type, the hint line and the limit as shown. */
export function customRuleView(row) {
  const meta = ruleMeta(row.metric);
  const op = opSymbol(row.operator);
  const isFormula = row.metric === 'formula';
  const showOp = meta.kind && !fixedOperator(meta);
  let limit;
  if (!meta.kind) limit = row.limit_text || '—';
  else if (isFormula) limit = `${row.formula || '…'} ${op} ${row.limit ?? '—'}`;
  else if (meta.kind === 'pct') limit = `${meta.special ? '' : `${op} `}${pctToInput(row.limit)}%`;
  else if (meta.kind === 'num') limit = `${op} ${row.limit ?? '—'} ${meta.unit}`;
  else limit = `${meta.special ? '' : `${op} `}${row.limit ?? '—'} ${meta.unit}`;
  return {
    typeName: row.type_name || metricLabel(row.metric),
    hint: `Custom · ${metricLabel(row.metric)}${showOp ? ` · ${operatorLabel(row.operator || meta.defaultOp)}` : ''}${isFormula && row.formula ? ` · ${row.formula}` : ''}`,
    limit,
    enabled: row.enabled !== false,
    track: trackLabel(row.tracks),
  };
}

/** Applies a typed built-in limit when it is valid (pct > 0 and ≤ 1000, int ≥ 1); else the draft is unchanged. */
export function applyBuiltinLimit(draft, field, kind, raw) {
  if (kind === 'pct') {
    const pct = inputToPct(raw);
    return pct == null ? draft : { ...draft, [field]: pct };
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return draft;
  return { ...draft, [field]: n };
}

/** "Last updated …", or '' before the first save. */
export function siacUpdatedLabel(draft) {
  return draft?.updated_at ? `Last updated ${new Date(draft.updated_at).toLocaleString()}` : '';
}

/** What admin_update_siac_rule_config receives. Throws "<rule>: <error>" for a bad formula. */
export function siacSavePayload(draft) {
  const customs = (draft.custom_rules || []).map((row) => {
    const metric = row.metric || 'guideline';
    const formula = metric === 'formula' ? String(row.formula || '').trim() : '';
    if (metric === 'formula') {
      const checked = validateFormula(formula);
      if (!checked.ok) throw new Error(`${row.label || 'Formula rule'}: ${checked.error}`);
    }
    return {
      id: String(row.id),
      type_name: String(row.type_name || row.label || 'Custom rule').trim(),
      label: String(row.label || '').trim() || 'Custom rule',
      enabled: row.enabled !== false,
      tracks: ['both', 'master', 'ea'].includes(row.tracks) ? row.tracks : 'both',
      metric,
      operator: row.operator === 'lte' ? 'lte' : 'gte',
      limit: metric === 'guideline' || row.limit == null ? null : Number(row.limit),
      limit_text: String(row.limit_text || '').trim(),
      formula,
    };
  });
  return {
    history_days_min: draft.history_days_min,
    daily_loss_max_pct: draft.daily_loss_max_pct,
    overall_loss_max_pct: draft.overall_loss_max_pct,
    max_dd_max_pct: draft.max_dd_max_pct,
    risk_per_trade_max_pct: draft.risk_per_trade_max_pct,
    losing_streak_max: draft.losing_streak_max,
    enabled_rules: draft.enabled_rules,
    rule_labels: draft.rule_labels,
    custom_rules: customs,
  };
}
