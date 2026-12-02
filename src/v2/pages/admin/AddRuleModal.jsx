import { useId } from 'react';
import { LuPlus } from 'react-icons/lu';
import { useAddRuleForm } from '../../../hooks/useSiacRules';
import {
  FORMULA_VAR_OPTIONS,
  METRIC_SELECT_OPTIONS,
  OPERATOR_CHOICES,
  RULE_TRACK_CHOICES,
  SIAC_COPY,
  STATUS_OPTIONS,
  enabledFromStatus,
  statusFromEnabled,
} from '../../../lib/siacRulesAdmin';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import Textarea from '../../ui/Textarea';

const toSeg = (choices) => choices.map((c) => ({ id: c.value, label: c.label }));
const OPERATOR_SEG = toSeg(OPERATOR_CHOICES);
const TRACK_SEG = toSeg(RULE_TRACK_CHOICES);
const STATUS_SEG = toSeg(STATUS_OPTIONS);

/** A labelled group for a Seg (Seg names itself with `label`; this shows the same text). */
function SegField({ label, children }) {
  return (
    <div className="v2-field">
      <span className="v2-field__label" aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

/** "Add rule": a custom SIAC rule, added to the draft (the rules page's Save stores it). */
export default function AddRuleModal({ open, onClose, onAdd, existingTypes }) {
  const r = useAddRuleForm({ open, existingTypes, onAdd, onClose });
  const formId = useId();
  const hintId = useId();
  const { form, hints, preview } = r;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add rule"
      size="lg"
      footer={(
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form={formId}>
            <LuPlus aria-hidden="true" />
            Add rule
          </Button>
        </>
      )}
    >
      <form id={formId} className="adm-form adm-rule-form" onSubmit={r.submit} noValidate>
        <p className="adm-intro">{SIAC_COPY.addIntro}</p>
        {r.error ? <p className="adm-error" role="alert">{r.error}</p> : null}

        {r.templates.length > 0 ? (
          <div className="adm-chips-block">
            <p className="adm-hint" id={hintId}>{SIAC_COPY.quickStart}</p>
            <div className="adm-chips" role="group" aria-labelledby={hintId}>
              {r.templates.map((t) => (
                <button key={t.key} type="button" className="adm-chip" onClick={() => r.applyTemplate(t)}>
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <Field label="Rule name">
          <Input
            data-autofocus
            placeholder="e.g. Max weekly loss"
            value={form.name}
            onChange={(e) => r.setName(e.target.value)}
          />
        </Field>

        <div>
          <Field label="How it scores">
            <Select options={METRIC_SELECT_OPTIONS} value={form.metric} onChange={(e) => r.setMetric(e.target.value)} />
          </Field>
          <p className="adm-hint adm-hint--below">{hints.scoreHint}</p>
        </div>

        {hints.isFormula ? (
          <div>
            <Field label="Formula">
              <Textarea
                className="mono"
                placeholder="e.g. win_rate * 100"
                value={form.formula}
                onChange={(e) => r.setFormula(e.target.value)}
                spellCheck={false}
              />
            </Field>
            <p className="adm-hint adm-hint--below">{SIAC_COPY.formulaHint}</p>
            <div className="adm-chips" role="group" aria-label="Insert a metric">
              {FORMULA_VAR_OPTIONS.map((v) => (
                <button key={v.value} type="button" className="adm-chip mono" title={v.label} onClick={() => r.insertFormulaVar(v.value)}>
                  {v.value}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {hints.showOperator ? (
          <SegField label="Pass when">
            <Seg label="Pass when" options={OPERATOR_SEG} value={form.operator === 'lte' ? 'lte' : 'gte'} onChange={r.setOperator} />
          </SegField>
        ) : null}

        <div className="adm-form__grid">
          {hints.scored ? (
            <div>
              <Field label={hints.unit ? `${hints.limitLabel} (${hints.unit})` : hints.limitLabel}>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={hints.min}
                  step={hints.step}
                  placeholder={hints.placeholder}
                  value={form.limitInput}
                  onChange={(e) => r.setLimitInput(e.target.value)}
                />
              </Field>
              {hints.specialHint ? <p className="adm-hint adm-hint--below">{hints.specialHint}</p> : null}
            </div>
          ) : (
            <Field label="Note (optional)">
              <Input placeholder="Shown next to the rule" value={form.limitText} onChange={(e) => r.setLimitText(e.target.value)} />
            </Field>
          )}
          <SegField label="Applies to">
            <Seg label="Applies to" options={TRACK_SEG} value={form.tracks} onChange={r.setTracks} />
          </SegField>
        </div>

        <SegField label="Status">
          <Seg
            label="Rule status"
            options={STATUS_SEG}
            value={statusFromEnabled(form.enabled)}
            onChange={(v) => r.setEnabled(enabledFromStatus(v))}
          />
        </SegField>

        <section className="adm-preview adm-well" aria-label="Preview">
          <p className="adm-preview__title">Preview</p>
          <div className="adm-preview__chips">
            <span className="adm-strong">{preview.name}</span>
            <Badge>{preview.track}</Badge>
            <Badge>{preview.limit}</Badge>
            <Badge tone={preview.active ? 'accent' : 'neutral'}>{preview.status}</Badge>
          </div>
        </section>
        <p className="adm-hint">{SIAC_COPY.addFooter}</p>
      </form>
    </Modal>
  );
}
