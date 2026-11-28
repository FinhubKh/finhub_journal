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
      <form id={formId} className="ad-form ad-rule-form" onSubmit={r.submit} noValidate>
        <p className="ad-intro">{SIAC_COPY.addIntro}</p>
        {r.error ? <p className="ad-error" role="alert">{r.error}</p> : null}

        {r.templates.length > 0 ? (
          <div className="ad-chips-block">
            <p className="ad-hint" id={hintId}>{SIAC_COPY.quickStart}</p>
            <div className="ad-chips" role="group" aria-labelledby={hintId}>
              {r.templates.map((t) => (
                <button key={t.key} type="button" className="ad-chip" onClick={() => r.applyTemplate(t)}>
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
          <p className="ad-hint ad-hint--below">{hints.scoreHint}</p>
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
            <p className="ad-hint ad-hint--below">{SIAC_COPY.formulaHint}</p>
            <div className="ad-chips" role="group" aria-label="Insert a metric">
              {FORMULA_VAR_OPTIONS.map((v) => (
                <button key={v.value} type="button" className="ad-chip mono" title={v.label} onClick={() => r.insertFormulaVar(v.value)}>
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

        <div className="ad-form__grid">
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
              {hints.specialHint ? <p className="ad-hint ad-hint--below">{hints.specialHint}</p> : null}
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

        <section className="ad-preview ad-well" aria-label="Preview">
          <p className="ad-preview__title">Preview</p>
          <div className="ad-preview__chips">
            <span className="ad-strong">{preview.name}</span>
            <Badge>{preview.track}</Badge>
            <Badge>{preview.limit}</Badge>
            <Badge tone={preview.active ? 'accent' : 'neutral'}>{preview.status}</Badge>
          </div>
        </section>
        <p className="ad-hint">{SIAC_COPY.addFooter}</p>
      </form>
    </Modal>
  );
}
