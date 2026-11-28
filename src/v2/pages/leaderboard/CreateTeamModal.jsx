import { useId } from 'react';
import { useCreateTeamForm } from '../../../hooks/useTeamForms';
import { TEAM_DESCRIPTION_MAX, TEAM_NAME_MAX, TEAM_TAG_MAX, teamColorOptions } from '../../../lib/teams';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Textarea from '../../ui/Textarea';
import TeamAccountField from './TeamAccountField';
import './teams.css';

const FORM_ID = 'tm-create-form';
const COLORS = teamColorOptions();

function Required({ children }) {
  return (
    <>
      {children} <span className="tm-req" aria-hidden="true">*</span>
    </>
  );
}

/** "Create new team": name, tag, description, colour and the representing account. */
export default function CreateTeamModal({ open, onClose, onSuccess, tradingAccounts = [], canPickAccount = true }) {
  const f = useCreateTeamForm({ open, tradingAccounts, onClose, onSuccess });
  const colorName = useId();
  const safeClose = () => {
    if (!f.loading) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={safeClose}
      title="Create new team"
      footer={(
        <>
          <Button onClick={safeClose} disabled={f.loading}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={f.loading}>
            {f.loading ? 'Creating…' : 'Create team'}
          </Button>
        </>
      )}
    >
      {/* Native required / maxLength checks, as in classic; the server words the rest. */}
      <form id={FORM_ID} className="tm-form" onSubmit={f.handleSubmit}>
        <p className="v2-dim">Form a trading clan and compete with other teams on the leaderboard.</p>
        {f.error ? <p className="tm-error" role="alert">{f.error}</p> : null}

        <div className="tm-grid">
          <Field label={<Required>Team name</Required>}>
            <Input
              required
              maxLength={TEAM_NAME_MAX}
              placeholder="e.g. Bullish Traders"
              value={f.name}
              onChange={(e) => f.setName(e.target.value)}
              data-autofocus
            />
          </Field>
          <Field label={<Required>Tag</Required>}>
            <Input
              className="tm-tag"
              required
              maxLength={TEAM_TAG_MAX}
              placeholder="BULL"
              value={f.tag}
              onChange={(e) => f.setTag(e.target.value)}
              autoComplete="off"
            />
          </Field>
        </div>

        <Field label="Description">
          <Textarea
            rows={2}
            maxLength={TEAM_DESCRIPTION_MAX}
            placeholder="What is your team's focus or motto?"
            value={f.description}
            onChange={(e) => f.setDescription(e.target.value)}
          />
        </Field>

        <fieldset className="tm-fieldset">
          <legend className="v2-field__label">Team color theme</legend>
          <div className="tm-swatches">
            {COLORS.map((c) => (
              <label key={c.value} className="tm-swatch" style={{ '--tm-color': c.value }} title={c.label}>
                <input
                  type="radio"
                  className="tm-swatch__input"
                  name={colorName}
                  value={c.value}
                  checked={f.color === c.value}
                  onChange={() => f.setColor(c.value)}
                />
                <span className="sr-only">{c.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <TeamAccountField
          accounts={f.publishedAccounts}
          value={f.accountId}
          onChange={f.setAccountId}
          canPick={canPickAccount}
          disabled={f.loading}
        >
          You don't have any published trading accounts yet. Your team will be created, but to contribute PnL to
          your team rank, publish an account in <strong>Accounts</strong>.
        </TeamAccountField>
      </form>
    </Modal>
  );
}
