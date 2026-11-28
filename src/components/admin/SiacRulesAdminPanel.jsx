import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuPlus, LuTrash2, LuX } from 'react-icons/lu';
import { useAddRuleForm, useSiacRulesAdmin } from '../../hooks/useSiacRules';
import {
  FORMULA_VAR_OPTIONS,
  METRIC_SELECT_OPTIONS,
  OPERATOR_CHOICES,
  RULE_TRACK_CHOICES,
  SIAC_COPY,
  STATUS_OPTIONS,
  enabledFromStatus,
  statusFromEnabled,
  trackLabel,
} from '../../lib/siacRulesAdmin';
import CustomDropdown from '../common/CustomDropdown';
import {
  btnDanger, btnGhost, btnOutline, btnPrimary, card,
  emptyState, input, label, msgError, select, tableTd, tableTh,
} from '../../lib/ui';

const formSelectBtn = `${select} inline-flex items-center justify-between gap-2 text-left font-normal`;
const tableSelectBtn = `${select} inline-flex min-w-[7.5rem] items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold`;

function SegmentedControl({ value, onChange, options, ariaLabel }) {
  return (
    <div className="inline-flex w-full rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800/80" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
              active
                ? opt.tone === 'success'
                  ? 'bg-white text-emerald-700 shadow-sm dark:bg-zinc-800 dark:text-emerald-400'
                  : opt.tone === 'danger'
                    ? 'bg-white text-rose-700 shadow-sm dark:bg-zinc-800 dark:text-rose-400'
                    : 'bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function AddRuleModal({ open, onClose, onAdd, existingTypes }) {
  const {
    form, error: formError, templates, hints, preview,
    applyTemplate, setMetric, insertFormulaVar, setName, setFormula, setLimitInput, setLimitText,
    setOperator, setTracks, setEnabled, submit: handleSubmit,
  } = useAddRuleForm({ open, existingTypes, onAdd, onClose });

  // Scroll lock and Escape only; the form resets in useAddRuleForm when it opens.
  useEffect(() => {
    if (!open) return undefined;
    document.body.style.overflow = 'hidden';
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const { meta, isFormula, showOperator } = hints;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={onClose}
    >
      <div
        className={`${card} flex max-h-[min(90vh,40rem)] w-full max-w-xl flex-col overflow-hidden shadow-xl`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-siac-rule-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-600 dark:text-violet-400">
              SIAC
            </p>
            <h3 id="add-siac-rule-title" className="mt-0.5 text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Add rule
            </h3>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {SIAC_COPY.addIntro}
            </p>
          </div>
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            onClick={onClose}
            aria-label="Close"
          >
            <LuX className="h-4 w-4" />
          </button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {formError ? (
              <p className={`${msgError} rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-900/50 dark:bg-rose-950/30`}>
                {formError}
              </p>
            ) : null}

            {templates.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {SIAC_COPY.quickStart}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-violet-600 dark:hover:bg-violet-950/40 dark:hover:text-violet-300"
                      onClick={() => applyTemplate(t)}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <label className={label} htmlFor="add-rule-name">Rule name</label>
              <input
                id="add-rule-name"
                className={input}
                placeholder="e.g. Max weekly loss"
                value={form.name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div>
              <label className={label}>How it scores</label>
              <CustomDropdown
                className="w-full"
                menuClassName="w-full"
                buttonClassName={formSelectBtn}
                value={form.metric}
                onChange={setMetric}
                options={METRIC_SELECT_OPTIONS}
                ariaLabel="How it scores"
              />
              <p className="mt-1.5 text-xs text-zinc-400 dark:text-zinc-500">
                {hints.scoreHint}
              </p>
            </div>

            {isFormula ? (
              <div>
                <label className={label} htmlFor="add-rule-formula">Formula</label>
                <textarea
                  id="add-rule-formula"
                  className={`${input} min-h-[4.5rem] resize-y font-mono text-sm`}
                  placeholder="e.g. win_rate * 100"
                  value={form.formula}
                  onChange={(e) => setFormula(e.target.value)}
                  spellCheck={false}
                />
                <p className="mt-1.5 text-xs text-zinc-400 dark:text-zinc-500">
                  {SIAC_COPY.formulaHint}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {FORMULA_VAR_OPTIONS.map((v) => (
                    <button
                      key={v.value}
                      type="button"
                      title={v.label}
                      className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-violet-600 dark:hover:bg-violet-950/40 dark:hover:text-violet-300"
                      onClick={() => insertFormulaVar(v.value)}
                    >
                      {v.value}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              {showOperator ? (
                <div className="sm:col-span-2">
                  <label className={label}>Pass when</label>
                  <div className="max-w-sm">
                    <SegmentedControl
                      value={form.operator === 'lte' ? 'lte' : 'gte'}
                      onChange={setOperator}
                      options={OPERATOR_CHOICES}
                      ariaLabel="Pass when"
                    />
                  </div>
                </div>
              ) : null}

              {meta?.kind ? (
                <div>
                  <label className={label} htmlFor="add-rule-limit">
                    {hints.limitLabel}
                  </label>
                  <div className="relative">
                    <input
                      id="add-rule-limit"
                      className={`${input} ${meta.unit ? 'pr-14' : ''}`}
                      type="number"
                      min={hints.min}
                      step={hints.step}
                      value={form.limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      placeholder={hints.placeholder}
                    />
                    {meta.unit ? (
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-zinc-400">
                        {meta.unit}
                      </span>
                    ) : null}
                  </div>
                  {hints.specialHint ? (
                    <p className="mt-1 text-xs text-zinc-400">{hints.specialHint}</p>
                  ) : null}
                </div>
              ) : (
                <div>
                  <label className={label} htmlFor="add-rule-note">
                    Note <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <input
                    id="add-rule-note"
                    className={input}
                    placeholder="Shown next to the rule"
                    value={form.limitText}
                    onChange={(e) => setLimitText(e.target.value)}
                  />
                </div>
              )}
              <div>
                <label className={label}>Applies to</label>
                <SegmentedControl
                  value={form.tracks}
                  onChange={setTracks}
                  options={RULE_TRACK_CHOICES}
                  ariaLabel="Applies to"
                />
              </div>
              <div className="sm:col-span-2">
                <label className={label}>Status</label>
                <div className="max-w-xs">
                  <SegmentedControl
                    value={statusFromEnabled(form.enabled)}
                    onChange={(v) => setEnabled(enabledFromStatus(v))}
                    options={[
                      { value: 'active', label: 'Active', tone: 'success' },
                      { value: 'close', label: 'Close', tone: 'danger' },
                    ]}
                    ariaLabel="Rule status"
                  />
                </div>
              </div>
            </div>

            <section className="rounded-2xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
                Preview
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-white px-2.5 py-1 text-sm font-semibold text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100">
                  {preview.name}
                </span>
                <span className="rounded-md bg-zinc-200/80 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {preview.track}
                </span>
                <span className="rounded-md bg-zinc-200/80 px-2 py-0.5 text-[11px] font-medium tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {preview.limit}
                </span>
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                  preview.active
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                }`}
                >
                  {preview.active ? 'Active' : 'Close'}
                </span>
              </div>
            </section>
          </div>

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-zinc-100 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs text-zinc-400 dark:text-zinc-500">
              {SIAC_COPY.addFooter}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button className={btnGhost} type="button" onClick={onClose}>
                Cancel
              </button>
              <button className={btnPrimary} type="submit">
                <LuPlus className="h-4 w-4" />
                Add rule
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export default function SiacRulesAdminPanel() {
  const {
    loading,
    saving,
    canSave,
    error,
    updatedLabel,
    builtins,
    customs,
    existingTypes,
    setEnabled,
    setLabel,
    setLimit,
    blurLimit,
    addCustomRule,
    updateCustom,
    removeCustom,
    save: handleSave,
  } = useSiacRulesAdmin();
  const [addOpen, setAddOpen] = useState(false);
  const [headerTarget, setHeaderTarget] = useState(() =>
    typeof document !== 'undefined' ? document.getElementById('siac-header-actions') : null
  );

  useEffect(() => {
    if (!headerTarget && typeof document !== 'undefined') {
      const el = document.getElementById('siac-header-actions');
      if (el) setHeaderTarget(el);
    }
  }, [headerTarget]);

  if (loading) {
    return <div className={`${emptyState} flex-1`}>{SIAC_COPY.loading}</div>;
  }

  const actionButtons = (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <button
        className={`${btnOutline} gap-1.5 px-3.5 py-2 text-sm`}
        type="button"
        onClick={() => setAddOpen(true)}
      >
        <LuPlus className="h-4 w-4" />
        Add rule
      </button>
      <button
        className={`${btnPrimary} px-4 py-2 text-sm`}
        type="button"
        disabled={!canSave}
        onClick={handleSave}
      >
        {saving ? "Saving…" : "Save"}
      </button>
    </div>
  );

  return (
    <>
      {headerTarget ? createPortal(actionButtons, headerTarget) : null}
      <section className={`${card} flex min-h-0 flex-1 flex-col overflow-hidden`}>

      <div className="min-h-0 flex-1 overflow-auto">
        {error && <p className={`${msgError} px-4 pt-3`}>{error}</p>}
        {updatedLabel && (
          <p className="px-4 pt-3 text-xs text-zinc-400 dark:text-zinc-500">
            {updatedLabel}
          </p>
        )}

        <table className="w-full min-w-[960px] border-collapse text-left">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className={tableTh}>Rule</th>
              <th className={tableTh}>Applies to</th>
              <th className={tableTh}>Display label</th>
              <th className={tableTh}>Limit</th>
              <th className={tableTh}>Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {builtins.map(({ rule, enabled, label: labelText, limitInput: fieldValue }) => {
              return (
                <tr key={rule.id} className={!enabled ? 'opacity-55' : undefined}>
                  <td className={tableTd}>
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">{rule.name}</div>
                    <div className="text-[11px] text-zinc-400">Core · {rule.id}</div>
                  </td>
                  <td className={tableTd}>
                    <span className="text-sm text-zinc-600 dark:text-zinc-300">{trackLabel(rule.tracks)}</span>
                  </td>
                  <td className={tableTd}>
                    <input
                      className={`${input} min-w-[14rem]`}
                      value={labelText}
                      onChange={(e) => setLabel(rule.id, e.target.value)}
                    />
                  </td>
                  <td className={tableTd}>
                    {rule.field ? (
                      <div className="flex items-center gap-2">
                        <input
                          className={`${input} w-28`}
                          type="number"
                          min={rule.fieldKind === 'pct' ? 0.01 : 1}
                          step={rule.fieldKind === 'pct' ? 0.01 : 1}
                          value={fieldValue}
                          onChange={(e) => setLimit(rule.field, rule.fieldKind, e.target.value)}
                          onBlur={() => blurLimit(rule.field)}
                        />
                        <span className="text-xs text-zinc-400">{rule.unit}</span>
                      </div>
                    ) : (
                      <span className="text-sm text-zinc-400">Auto</span>
                    )}
                  </td>
                  <td className={tableTd}>
                    <CustomDropdown
                      className="w-[8.5rem]"
                      menuClassName="w-36"
                      buttonClassName={tableSelectBtn}
                      value={statusFromEnabled(enabled)}
                      onChange={(v) => setEnabled(rule.id, enabledFromStatus(v))}
                      options={STATUS_OPTIONS}
                      ariaLabel={`${rule.name} status`}
                    />
                  </td>
                </tr>
              );
            })}

            {customs.map(({ row, typeName, hint, limit: limitDisplay }) => {
              return (
                <tr key={row.id} className={row.enabled === false ? 'opacity-55' : undefined}>
                  <td className={tableTd}>
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">{typeName}</div>
                    <div className="text-[11px] text-zinc-400">
                      {hint}
                    </div>
                    <button
                      type="button"
                      className={`${btnDanger} mt-2 !px-2.5 !py-1.5 text-xs`}
                      onClick={() => removeCustom(row.id)}
                      title="Remove rule"
                    >
                      <LuTrash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </td>
                  <td className={tableTd}>
                    <span className="text-sm text-zinc-600 dark:text-zinc-300">{trackLabel(row.tracks)}</span>
                  </td>
                  <td className={tableTd}>
                    <span className="text-sm text-zinc-800 dark:text-zinc-200">{row.label}</span>
                  </td>
                  <td className={tableTd}>
                    <span className="tabular-nums text-sm text-zinc-600 dark:text-zinc-300">{limitDisplay}</span>
                  </td>
                  <td className={tableTd}>
                    <CustomDropdown
                      className="w-[8.5rem]"
                      menuClassName="w-36"
                      buttonClassName={tableSelectBtn}
                      value={statusFromEnabled(row.enabled !== false)}
                      onChange={(v) => updateCustom(row.id, { enabled: enabledFromStatus(v) })}
                      options={STATUS_OPTIONS}
                      ariaLabel={`${row.label || typeName} status`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AddRuleModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={addCustomRule}
        existingTypes={existingTypes}
      />
    </section>
    </>
  );
}
