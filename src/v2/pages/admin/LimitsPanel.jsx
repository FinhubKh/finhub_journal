import { useAppLimitsForm } from '../../../hooks/useAdminLimits';
import { LIMITS_COPY, MAX_LIMIT, overrideCountNote } from '../../../lib/adminLimits';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';

const FIELDS = [
  { key: 'maxTradingAccounts', label: 'Trading accounts' },
  { key: 'maxBacktests', label: 'Backtesting strategies' },
];

/** The platform default limits (every user without a custom limit). */
export default function LimitsPanel({ limits, overrideCount, onSaved }) {
  const f = useAppLimitsForm({ limits, onSaved });

  if (!limits) return <p className="adm-error" role="alert">{LIMITS_COPY.notConfigured}</p>;

  return (
    <GlassCard className="adm-card adm-card--narrow" title="Default limits per user">
      <form className="adm-form" onSubmit={f.handleSave} noValidate>
        <p className="adm-intro">
          {LIMITS_COPY.intro}
          {overrideCountNote(overrideCount)}
        </p>
        <div className="adm-form__grid">
          {FIELDS.map((field) => (
            <Field key={field.key} label={field.label}>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_LIMIT}
                step={1}
                value={f.form[field.key]}
                onChange={(e) => f.setField(field.key, e.target.value)}
              />
            </Field>
          ))}
        </div>
        <p className="adm-hint">{LIMITS_COPY.lowering}</p>
        <p className="adm-msg" role="status" data-tone={f.msg?.type === 'error' ? 'bad' : 'accent'}>{f.msg?.text || ''}</p>
        <div className="adm-form__actions">
          <Button variant="primary" type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save defaults'}</Button>
        </div>
      </form>
    </GlassCard>
  );
}
