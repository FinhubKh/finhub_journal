import { Link } from 'react-router-dom';
import { LuTriangleAlert } from 'react-icons/lu';
import { teamAccountOptions } from '../../../lib/teams';
import { V2_DASHBOARD } from '../../shell/nav';
import Field from '../../ui/Field';
import Select from '../../ui/Select';

const LABEL = 'Representing account';

/**
 * "Representing account" for the create / join forms: a select of published accounts, or
 * `children` (the form's own warning) when there are none.
 * canPick: false on the public route, which has no account list (no AppDataProvider); the
 * field then points to the dashboard leaderboard instead of claiming there are no accounts.
 */
export default function TeamAccountField({ accounts, value, onChange, canPick = true, disabled = false, children }) {
  if (!canPick) {
    return (
      <div className="v2-field">
        <span className="v2-field__label">{LABEL}</span>
        <p className="tm-note" data-tone="info">
          <span>
            Pick it later in your <Link to={`${V2_DASHBOARD}/leaderboard`}>dashboard leaderboard</Link>.
          </span>
        </p>
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="v2-field">
        <span className="v2-field__label">{LABEL}</span>
        <p className="tm-note">
          <LuTriangleAlert aria-hidden="true" />
          <span>{children}</span>
        </p>
      </div>
    );
  }

  return (
    <Field label={LABEL}>
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        options={teamAccountOptions(accounts, 'Select published account')}
        disabled={disabled}
      />
    </Field>
  );
}
