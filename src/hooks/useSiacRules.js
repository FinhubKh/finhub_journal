import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { adminUpdateSiacRuleConfig, fetchSiacRuleConfig } from '../api/siac';
import { DEFAULT_SIAC_CONFIG, mergeSiacConfig } from '../lib/riskEligibility';
import {
  BUILTIN_RULES,
  SIAC_COPY,
  appendFormulaVar,
  applyBuiltinLimit,
  applyRuleMetric,
  applyRuleTemplate,
  buildCustomRule,
  builtinRuleView,
  customRuleView,
  emptyRuleForm,
  existingRuleTypes,
  ruleFormHints,
  ruleFormPreview,
  ruleTemplates,
  siacSavePayload,
  siacUpdatedLabel,
} from '../lib/siacRulesAdmin';

/**
 * The SIAC rule config editor: loads the config, edits a draft, saves it (toasts the result).
 * A built-in limit field keeps what the admin types (`builtins[i].limitInput`) and applies it to
 * the draft only while it is valid; blurLimit(field) shows the applied value again.
 */
export function useSiacRulesAdmin() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(() => mergeSiacConfig(DEFAULT_SIAC_CONFIG));
  const [typed, setTyped] = useState({});
  // After a failed load the draft is only the defaults; saving it would overwrite the real
  // rules and re-score every tracked account.
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const cfg = await fetchSiacRuleConfig();
        if (!cancelled) setDraft(cfg);
      } catch (e) {
        if (!cancelled) {
          setError(e?.message || SIAC_COPY.loadError);
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function setEnabled(id, enabled) {
    setDraft((prev) => ({ ...prev, enabled_rules: { ...prev.enabled_rules, [id]: enabled } }));
  }

  function setLabel(id, text) {
    setDraft((prev) => ({ ...prev, rule_labels: { ...prev.rule_labels, [id]: text } }));
  }

  function setLimit(field, kind, raw) {
    setTyped((prev) => ({ ...prev, [field]: raw }));
    setDraft((prev) => applyBuiltinLimit(prev, field, kind, raw));
  }

  function blurLimit(field) {
    setTyped((prev) => {
      if (!Object.hasOwn(prev, field)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function addCustomRule(row) {
    setDraft((prev) => ({ ...prev, custom_rules: [...(prev.custom_rules || []), row] }));
  }

  function updateCustom(id, patch) {
    setDraft((prev) => ({
      ...prev,
      custom_rules: (prev.custom_rules || []).map((row) => (row.id === id ? { ...row, ...patch } : row)),
    }));
  }

  function removeCustom(id) {
    setDraft((prev) => ({ ...prev, custom_rules: (prev.custom_rules || []).filter((row) => row.id !== id) }));
  }

  async function save() {
    if (loadFailed) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await adminUpdateSiacRuleConfig(siacSavePayload(draft));
      setDraft(saved);
      setTyped({});
      toast.success(SIAC_COPY.saved);
    } catch (e) {
      setError(e?.message || SIAC_COPY.saveError);
      toast.error(SIAC_COPY.saveFailedToast);
    } finally {
      setSaving(false);
    }
  }

  const customs = draft.custom_rules || [];
  return {
    loading,
    saving,
    error,
    canSave: !saving && !loadFailed,
    updatedLabel: siacUpdatedLabel(draft),
    builtins: BUILTIN_RULES.map((rule) => {
      const view = builtinRuleView(rule, draft);
      const own = rule.field && Object.hasOwn(typed, rule.field);
      return { rule, ...view, limitInput: own ? typed[rule.field] : view.limitInput };
    }),
    customs: customs.map((row) => ({ row, ...customRuleView(row) })),
    existingTypes: existingRuleTypes(customs),
    setEnabled,
    setLabel,
    setLimit,
    blurLimit,
    addCustomRule,
    updateCustom,
    removeCustom,
    save,
  };
}

/**
 * The "Add rule" form. It starts empty each time it opens (not on every parent render).
 * submit(e) checks the form; a valid rule goes to onAdd(rule), then onClose().
 */
export function useAddRuleForm({ open, existingTypes, onAdd, onClose }) {
  const [form, setForm] = useState(emptyRuleForm);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm(emptyRuleForm());
    setError(null);
  }, [open]);

  function change(update, { clearError = true } = {}) {
    setForm(update);
    if (clearError) setError(null);
  }

  function submit(e) {
    e.preventDefault();
    const result = buildCustomRule(form);
    if (result.error) {
      setError(result.error);
      return;
    }
    onAdd(result.rule);
    onClose();
  }

  return {
    form,
    error,
    templates: ruleTemplates(existingTypes),
    hints: ruleFormHints(form),
    preview: ruleFormPreview(form),
    applyTemplate: (template) => change((prev) => applyRuleTemplate(prev, template)),
    setMetric: (metric) => change((prev) => applyRuleMetric(prev, metric)),
    insertFormulaVar: (name) => change((prev) => appendFormulaVar(prev, name)),
    setName: (name) => change((prev) => ({ ...prev, name })),
    setFormula: (formula) => change((prev) => ({ ...prev, formula })),
    setLimitInput: (limitInput) => change((prev) => ({ ...prev, limitInput })),
    setLimitText: (limitText) => change((prev) => ({ ...prev, limitText }), { clearError: false }),
    setOperator: (operator) => change((prev) => ({ ...prev, operator }), { clearError: false }),
    setTracks: (tracks) => change((prev) => ({ ...prev, tracks }), { clearError: false }),
    setEnabled: (enabled) => change((prev) => ({ ...prev, enabled }), { clearError: false }),
    submit,
  };
}
