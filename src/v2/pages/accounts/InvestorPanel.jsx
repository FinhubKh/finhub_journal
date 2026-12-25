import { LuKeyRound, LuPlug, LuRefreshCw, LuShieldAlert, LuTriangleAlert, LuUnlink } from 'react-icons/lu';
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
 * Investor-password sync of one account (inside the detail page's Sync card):
 * clean settings-row status with Sync now / Update login / Disconnect, or inline form.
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
        <div className="iv-grid">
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
        </div>

        <BrokerServerFields
          platform={form.platform}
          brokerId={form.brokerId}
          serverChoice={form.serverChoice}
          customServer={form.customServer}
          disabled={busy}
          onChange={c.applyBrokerFields}
        />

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
          <Button type="button" variant="ghost" onClick={busy ? c.cancelVerify : c.closeForm}>Cancel</Button>
        </div>
      </form>
    );
  } else if (view) {
    body = (
      <div className="iv-summary">
        <div className="iv-summary__info">
          <p className="iv-server">{view.serverLine}</p>
          <p className="iv-line" data-tone={view.synced ? 'synced' : 'never'} title={view.syncedTitle || undefined}>
            {view.syncedText}
          </p>
          {view.error ? (
            <p className="iv-alert" data-tone={view.error.kind} title={view.error.title || undefined}>
              {view.error.kind === 'retry'
                ? <LuTriangleAlert aria-hidden="true" />
                : <LuShieldAlert aria-hidden="true" />}
              <span>{view.error.text}</span>
            </p>
          ) : null}
        </div>

        <div className="iv-actions">
          <Button type="button" variant="primary" disabled={busy} onClick={() => void c.syncNow()}>
            <LuRefreshCw className={busy ? 'ac-spin' : undefined} aria-hidden="true" />
            <span>Sync now</span>
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => c.openForm(status)}>
            <LuKeyRound aria-hidden="true" />
            <span>{INVESTOR_COPY.updateCta}</span>
          </Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void c.disconnect()}>
            <LuUnlink aria-hidden="true" />
            <span>Disconnect</span>
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="iv-summary">
        <div className="iv-summary__info">
          <p className="iv-line">{connectIntro(account?.platform)}</p>
        </div>
        <div className="iv-actions">
          <Button type="button" variant="primary" onClick={() => c.openForm(null)}>
            <LuPlug aria-hidden="true" />
            <span>{INVESTOR_COPY.connectCta}</span>
          </Button>
        </div>
      </div>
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
