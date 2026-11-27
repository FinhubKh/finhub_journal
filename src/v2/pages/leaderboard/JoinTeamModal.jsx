import { useId } from 'react';
import { useJoinTeamForm } from '../../../hooks/useTeamForms';
import { JOIN_TEAM_TABS, teamMemberCountLabel } from '../../../lib/teams';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Seg from '../../ui/Seg';
import TeamAccountField from './TeamAccountField';
import './teams.css';

const FORM_ID = 'tm-join-form';
const ERROR_ID = 'tm-join-error';

/** "Join a team": pick one of the listed teams, or type an invite code. */
export default function JoinTeamModal({ open, onClose, onSuccess, teams = [], tradingAccounts = [], canPickAccount = true }) {
  const f = useJoinTeamForm({ open, tradingAccounts, onClose, onSuccess });
  const teamName = useId();
  const safeClose = () => {
    if (!f.loading) onClose();
  };
  const invalid = f.error && f.tab === 'code' ? { 'aria-invalid': true, 'aria-describedby': ERROR_ID } : {};
  // An error is about the tab it came from, so switching tabs clears it.
  const setTab = (v) => {
    f.clearError();
    f.setTab(v);
  };

  return (
    <Modal
      open={open}
      onClose={safeClose}
      title="Join a team"
      footer={(
        <>
          <Button onClick={safeClose} disabled={f.loading}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={f.loading}>
            {f.loading ? 'Joining…' : 'Join team'}
          </Button>
        </>
      )}
    >
      {/* noValidate: the classic messages, not the browser's, explain a missing team or code. */}
      <form id={FORM_ID} className="tm-form" onSubmit={f.handleSubmit} noValidate>
        <p className="v2-dim">Join an existing team to combine your trading stats with teammates.</p>
        <Seg label="Join by" options={JOIN_TEAM_TABS} value={f.tab} onChange={setTab} />
        {f.error ? <p id={ERROR_ID} className="tm-error" role="alert">{f.error}</p> : null}

        {f.tab === 'browse' ? (
          <fieldset className="tm-fieldset" aria-describedby={f.error ? ERROR_ID : undefined}>
            <legend className="v2-field__label">Select team</legend>
            {teams.length === 0 ? (
              <p className="tm-empty">No public teams available. You can create one or use an invite code!</p>
            ) : (
              <div className="tm-list">
                {teams.map((t) => (
                  <label key={t.teamId} className="tm-option" style={{ '--tm-color': t.color || undefined }}>
                    <input
                      type="radio"
                      name={teamName}
                      value={t.teamId}
                      checked={f.teamId === t.teamId}
                      onChange={() => f.setTeamId(t.teamId)}
                    />
                    <span className="tm-option__main">
                      <span className="tm-option__title">
                        <span className="tm-dot" aria-hidden="true" />
                        <span className="tm-option__name">{t.teamName}</span>
                        <Badge>[{t.teamTag}]</Badge>
                      </span>
                      {t.description ? <span className="tm-option__desc">{t.description}</span> : null}
                    </span>
                    <span className="tm-option__count">{teamMemberCountLabel(t.memberCount)}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        ) : (
          <Field label="Invite code">
            <Input
              className="tm-code"
              placeholder="e.g. A1B2C3D4"
              value={f.inviteCode}
              onChange={(e) => f.setInviteCode(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              {...invalid}
            />
          </Field>
        )}

        <TeamAccountField
          accounts={f.publishedAccounts}
          value={f.accountId}
          onChange={f.setAccountId}
          canPick={canPickAccount}
          disabled={f.loading}
        >
          You don't have any published trading accounts yet. You can join the team now, and link a published
          account later in Settings.
        </TeamAccountField>
      </form>
    </Modal>
  );
}
