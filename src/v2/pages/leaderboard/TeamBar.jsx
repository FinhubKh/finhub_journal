import { useId } from 'react';
import { Link } from 'react-router-dom';
import { LuHandshake, LuPlus, LuShield } from 'react-icons/lu';
import { V2_BASE } from '../../../lib/basePath';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Select from '../../ui/Select';

/** Team mode banner: my team (account select, details, leave), join/create, or sign-in prompt. */
/**
 * canChangeAccount: false on the public route, which has no account list (no AppDataProvider);
 * the account switch then links to the dashboard leaderboard instead of showing an empty select.
 */
export default function TeamBar({ isAuthenticated, userTeam, publishedAccounts, canChangeAccount = true, leaving, onChangeAccount, onViewTeam, onLeave, onJoin, onCreate }) {
  const repLabelId = useId();
  if (!isAuthenticated) {
    return (
      <div className="v2-glass lb-bar">
        <div>
          <p className="lb-bar__title">Sign in to join or create a team</p>
          <p className="v2-dim">Teams compete on combined PnL across their members.</p>
        </div>
        <Link className="v2-btn v2-btn--primary" to={`${V2_BASE}/login`}>Sign in</Link>
      </div>
    );
  }

  if (!userTeam) {
    return (
      <div className="v2-glass lb-bar">
        <div>
          <p className="lb-bar__title">You are not in a team</p>
          <p className="v2-dim">Join an existing team or create your own to compete on the Team Leaderboard.</p>
        </div>
        <div className="lb-bar__actions">
          <Button onClick={onJoin}>
            <LuHandshake aria-hidden="true" />
            Join team
          </Button>
          <Button variant="primary" onClick={onCreate}>
            <LuPlus aria-hidden="true" />
            Create team
          </Button>
        </div>
      </div>
    );
  }

  const options = [
    { value: '', label: '— None —' },
    ...publishedAccounts.map((a) => ({ value: a.id, label: a.name })),
  ];

  return (
    <div className="v2-glass lb-bar" style={{ '--lb-color': userTeam.teamColor || undefined }}>
      <div className="lb-bar__main">
        <span className="lb-bar__icon" aria-hidden="true"><LuShield /></span>
        <div>
          <p className="lb-bar__title">
            {userTeam.teamName}
            <Badge>[{userTeam.teamTag}]</Badge>
            <Badge>{userTeam.role}</Badge>
          </p>
          <div className="lb-bar__sub">
            <span id={repLabelId}>Representing account</span>
            {canChangeAccount ? (
              <Select
                aria-labelledby={repLabelId}
                value={userTeam.accountId || ''}
                onChange={(e) => onChangeAccount(e.target.value)}
                options={options}
              />
            ) : (
              <Link className="lb-link" to={`${V2_DASHBOARD}/leaderboard`}>Change it in your dashboard</Link>
            )}
          </div>
        </div>
      </div>
      <div className="lb-bar__actions">
        <Button variant="primary" onClick={onViewTeam}>View my team details</Button>
        <Button variant="danger" disabled={leaving} onClick={onLeave}>{leaving ? 'Leaving…' : 'Leave team'}</Button>
      </div>
    </div>
  );
}
