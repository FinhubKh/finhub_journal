import { useAccountForm } from '../../../hooks/useAccountForm';
import { ACCOUNT_TYPES, PLATFORMS, PNL_DENOMINATIONS, RISK_TRACK_OPTIONS, platformLabel } from '../../../lib/accounts';
import { ACCOUNT_FORM_COPY, accountFormTitle, accountReviewRows } from '../../../lib/accountForm';
import { SIAC_ENABLED } from '../../../lib/siacView';
import { stepProgress } from '../../../lib/stepProgress';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import PasswordField from '../../ui/PasswordField';
import Select from '../../ui/Select';
import BrokerServerFields from './BrokerServerFields';
import './account-form.css';

const FORM_ID = 'af-form';

function StepProgress({ steps, index }) {
  const progress = stepProgress(index, steps.length);
  const step = steps[index];
  return (
    <div className="af-progress">
      <div className="af-progress__meta">
        <span>{progress.label}</span>
        <span>{progress.percent}</span>
      </div>
      <div className="af-progress__bar" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s.id} className="af-progress__seg" data-on={i <= index || undefined} />
        ))}
      </div>
      <h3 className="af-progress__title">{step?.title}</h3>
      {step?.hint ? <p className="af-hint">{step.hint}</p> : null}
    </div>
  );
}

/** Name, platform, type, currency and risk track (edit form and the wizard's first step). */
function Basics({ f }) {
  const { form, setField, isEdit } = f;
  return (
    <div className="af-fields">
      <Field label="Account name">
        <Input
          placeholder={isEdit ? ACCOUNT_FORM_COPY.editNamePlaceholder : ACCOUNT_FORM_COPY.createNamePlaceholder}
          value={form.name}
          onChange={(e) => setField('name', e.target.value)}
          autoFocus
          data-autofocus
        />
      </Field>
      <div className="af-stack">
        <Field label="Platform">
          <Select options={PLATFORMS} value={form.platform || 'mt5'} onChange={(e) => setField('platform', e.target.value)} />
        </Field>
        <p className="af-hint">{isEdit ? ACCOUNT_FORM_COPY.editPlatformHint : ACCOUNT_FORM_COPY.createPlatformHint}</p>
      </div>
      <div className="af-grid">
        <Field label="Type">
          <Select options={ACCOUNT_TYPES} value={form.accountType} onChange={(e) => setField('accountType', e.target.value)} />
        </Field>
        <Field label="Account currency">
          <Select options={PNL_DENOMINATIONS} value={form.pnlDenomination} onChange={(e) => setField('pnlDenomination', e.target.value)} />
        </Field>
      </div>
      <p className="af-hint">
        Choose <strong>Cent account</strong> if your broker shows PnL in cents (e.g. USC). Sync stores the same numbers
        MetaTrader shows; switching Cent ↔ USD automatically rescales existing trades (×100 / ÷100).
      </p>
      {SIAC_ENABLED ? (
        <div className="af-stack">
          <Field label="Risk track (optional)">
            <Select options={RISK_TRACK_OPTIONS} value={form.riskTrack || ''} onChange={(e) => setField('riskTrack', e.target.value)} />
          </Field>
          <p className="af-hint">{ACCOUNT_FORM_COPY.riskTrackHint}</p>
        </div>
      ) : null}
    </div>
  );
}

function Credentials({ f }) {
  const { form, setField } = f;
  const plat = platformLabel(form.platform);
  return (
    <div className="af-fields">
      <Field label="Platform">
        <Select options={PLATFORMS} value={form.platform || 'mt5'} onChange={(e) => setField('platform', e.target.value)} />
      </Field>
      <Field label={`${plat} login`}>
        <Input
          placeholder={`${plat} login number`}
          value={form.mt5Login}
          onChange={(e) => setField('mt5Login', e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
        />
      </Field>
      <PasswordField
        label="Investor password"
        placeholder="Investor (read-only) password"
        value={form.investorPassword}
        onChange={(e) => setField('investorPassword', e.target.value)}
        autoComplete="new-password"
      />
      <p className="af-hint">{ACCOUNT_FORM_COPY.passwordNote}</p>
    </div>
  );
}

function Review({ form }) {
  return (
    <dl className="af-review">
      {accountReviewRows(form).map((row) => (
        <div key={row.label} className="af-review__row">
          <dt>{row.label}</dt>
          <dd className={row.truncate ? 'af-review__value is-trunc' : 'af-review__value'} title={row.truncate ? row.title : undefined}>
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Add (five-step wizard) or edit a trading account. */
export default function AccountFormModal({ mode, account, tradingAccounts, onClose, onSaved }) {
  const f = useAccountForm({ mode, account, tradingAccounts, onClose, onSaved });
  const safeClose = () => {
    if (!f.busy) onClose();
  };
  const stepId = f.step?.id;
  let submitLabel = 'Continue';
  if (f.isEdit || f.isLastCreateStep) {
    if (f.busy) submitLabel = f.isEdit ? 'Saving…' : 'Verifying…';
    else submitLabel = f.isEdit ? 'Save changes' : 'Create account';
  }

  return (
    <Modal
      open
      onClose={safeClose}
      title={accountFormTitle(f.isEdit, account)}
      footer={(
        <>
          {!f.isEdit && f.stepIndex > 0 ? (
            <Button className="af-back" disabled={f.busy} onClick={f.goBack}>Back</Button>
          ) : (
            <Button className="af-back" disabled={f.busy} onClick={safeClose}>Cancel</Button>
          )}
          <Button variant="primary" type="submit" form={FORM_ID} disabled={f.busy}>{submitLabel}</Button>
        </>
      )}
    >
      <form id={FORM_ID} className="af-form" onSubmit={f.handleSubmit} noValidate>
        {f.isEdit ? (
          <Basics f={f} />
        ) : (
          <>
            <StepProgress steps={f.steps} index={f.stepIndex} />
            {stepId === 'basics' ? <Basics f={f} /> : null}
            {stepId === 'broker' || stepId === 'server' ? (
              <BrokerServerFields
                key={stepId}
                mode={stepId}
                platform={f.form.platform}
                brokerId={f.form.brokerId}
                serverChoice={f.form.serverChoice}
                customServer={f.form.customServer}
                onChange={f.applyBrokerFields}
              />
            ) : null}
            {stepId === 'credentials' ? <Credentials f={f} /> : null}
            {stepId === 'review' ? <Review form={f.form} /> : null}
          </>
        )}
        {f.msg ? <p className="af-msg" role="alert">{f.msg.text}</p> : null}
      </form>
    </Modal>
  );
}
