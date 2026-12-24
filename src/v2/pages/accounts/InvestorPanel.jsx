import { useInvestorConnect } from '../../../hooks/useInvestorConnect';
import { PLATFORMS, normalizePlatform, platformLabel } from '../../../lib/accounts';
import { INVESTOR_COPY, connectIntro, investorStatusView, verifyingNote } from '../../../lib/investorConnect';
import SyncProgressModal from '../../shared/SyncProgressModal';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import PasswordField from '../../ui/PasswordField';
import Select from '../../ui/Select';
import BrokerServerFields from './BrokerServerFields';
import './investor.css';

const FORM_ID = 'iv-form';

/**
 * Investor-password sync of one account (inside the detail page's Sync panel): status with
 * Sync now / Update login / Disconnect, or the connect/update form. `status` is the credential
 * row (null when none).
 */
export default function InvestorPanel({ account, status, onChanged }) {
  const c = useInvestorConnect({ account, status, onChanged });
  const { form, setField, busy, msg, editingExisting } = c;
  const plat = platformLabel(form.platform);
  const view = investorStatusView(status);

  let body;
  if (c.formOpen) {
    const submitLabel = busy ? 'Verifying…' : editingExisting ? 'Save & verify' : 'Connect';
    body = (
      <form id={FORM_ID} className="iv-form" onSubmit={c.save} noValidate>
        {editingExisting ? <p className="af-hint">{INVESTOR_COPY.updateIntro}</p> : null}
        <div className="iv-stack">
          <Field label="Platform">
            <Select
              name="platform"
              options={PLATFORMS}
              value={normalizePlatform(form.platform)}
              onChange={(e) => setField('platform', e.target.value)}
              disabled={busy}
            />
          </Field>
          <p className="af-hint">{INVESTOR_COPY.platformHint}</p>
        </div>
        <BrokerServerFields
          platform={form.platform}
          brokerId={form.brokerId}
          serverChoice={form.serverChoice}
          customServer={form.customServer}
          disabled={busy}
          onChange={c.applyBrokerFields}
        />
        <Field label={`${plat} login`}>
          <Input
            name="login"
            placeholder={`${plat} login number`}
            value={form.login}
            onChange={(e) => setField('login', e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
            required
          />
        </Field>
        <PasswordField
          name="investorPassword"
          label={editingExisting ? 'New investor password' : 'Investor password'}
          placeholder={editingExisting ? INVESTOR_COPY.updatePasswordPlaceholder : 'Investor (read-only) password'}
          value={form.investorPassword}
          onChange={(e) => setField('investorPassword', e.target.value)}
          autoComplete="new-password"
          autoFocus={editingExisting}
          disabled={busy}
          required
        />
        {busy ? <p className="af-hint" role="status">{verifyingNote(form.platform)}</p> : null}
        {msg ? <p className="af-msg" role="alert">{msg}</p> : null}
        <div className="iv-actions">
          <Button variant="primary" type="submit" disabled={busy}>{submitLabel}</Button>
          <Button type="button" onClick={busy ? c.cancelVerify : c.closeForm}>Cancel</Button>
        </div>
      </form>
    );
  } else if (view) {
    body = (
      <>
        <p className="iv-line">{view.serverLine}</p>
        <p className="iv-line" data-tone={view.synced ? 'synced' : 'never'} title={view.syncedTitle || undefined}>
          {view.syncedText}
        </p>
        {view.error ? (
          <p className="iv-line" data-tone={view.error.kind} title={view.error.title || undefined}>{view.error.text}</p>
        ) : null}
        <div className="iv-actions">
          <Button type="button" disabled={busy} onClick={() => void c.syncNow()}>Sync now</Button>
          <Button type="button" disabled={busy} onClick={() => c.openForm(status)}>{INVESTOR_COPY.updateCta}</Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void c.disconnect()}>Disconnect</Button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className="iv-line">{connectIntro(account?.platform)}</p>
        <div className="iv-actions">
          <Button type="button" variant="primary" onClick={() => c.openForm(null)}>{INVESTOR_COPY.connectCta}</Button>
        </div>
      </>
    );
  }

  return (
    <div className="iv-panel">
      {body}
      <SyncProgressModal
        open={c.syncModalOpen}
        accountName={account?.name}
        stage={c.syncStage}
        platform={account?.platform || form.platform}
        kind={c.progressKind}
        onBackground={c.syncInBackground}
      />
    </div>
  );
}
