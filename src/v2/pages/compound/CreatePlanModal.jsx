import { useState } from 'react';
import { initialPlanForm, linkAccountToForm, validatePlanForm } from '../../../lib/compounding/planForm';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Select from '../../ui/Select';

const FORM_ID = 'cp-create-form';
const ERROR_ID = 'cp-create-error';

const NUMBER_FIELDS = [
  { key: 'startingBalance', label: 'Starting capital' },
  { key: 'targetBalance', label: 'Target balance' },
  { key: 'targetProfitPercent', label: 'Profit % per win' },
  { key: 'riskPercent', label: 'Risk % per trade' },
];

/** Mount it only while open (the page renders it conditionally) so each open starts fresh. */
export default function CreatePlanModal({ tradingAccounts, initialData, onCreate, onClose, onCreated }) {
  const [form, setForm] = useState(() => initialPlanForm(initialData));
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0); // remounts the alert so a repeated error is announced again
  const [saving, setSaving] = useState(false);
  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const close = () => {
    if (!saving) onClose();
  };
  const accountOptions = [
    { value: '', label: 'None (standalone)' },
    ...tradingAccounts.map((a) => ({ value: a.id, label: a.name })),
  ];
  const invalid = error ? { 'aria-invalid': true, 'aria-describedby': ERROR_ID } : {};

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const result = validatePlanForm(form);
    if (result.error) {
      setError(result.error);
      setErrorKey((k) => k + 1);
      return;
    }
    setError('');
    setSaving(true);
    try {
      const created = await onCreate(result.values);
      if (created) onCreated(created);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={close}
      title="New compounding plan"
      footer={(
        <>
          <Button onClick={close} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={saving}>
            {saving ? 'Creating…' : 'Create plan'}
          </Button>
        </>
      )}
    >
      <form id={FORM_ID} className="cp-form" onSubmit={submit} noValidate>
        <p className="v2-dim">Capital, target balance, profit % per win, and risk % — generates your compound table.</p>
        <Field label="Plan name">
          <Input
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="e.g. $20 to $20k challenge"
            data-autofocus
            {...invalid}
          />
        </Field>
        <div className="cp-form__grid">
          {NUMBER_FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <Input
                type="number"
                step="any"
                inputMode="decimal"
                value={form[f.key]}
                onChange={(e) => setField(f.key, e.target.value)}
                {...invalid}
              />
            </Field>
          ))}
        </div>
        <Field label="Link trading account (optional)">
          <Select
            value={form.tradingAccountId}
            onChange={(e) => setForm((prev) => linkAccountToForm(prev, tradingAccounts, e.target.value))}
            options={accountOptions}
          />
        </Field>
        {error ? <p key={errorKey} id={ERROR_ID} className="cp-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}
