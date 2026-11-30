import { useState } from 'react';
import { toast } from 'react-toastify';
import { useOptionalAppData } from '../../../context/AppDataContext';
import { useAuth } from '../../../context/AuthContext';
import { useLeaderboard } from '../../../hooks/useLeaderboard';
import {
  LEADERBOARD_MODES,
  LEADERBOARD_SORTS,
  leaderboardLoadingLabel,
  leaderboardSubtitle,
} from '../../../lib/leaderboardView';
import { TEAMS_ENABLED, publishedTeamAccounts } from '../../../lib/teams';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import CreateTeamModal from './CreateTeamModal';
import GlobalTable from './GlobalTable';
import JoinTeamModal from './JoinTeamModal';
import TeamBar from './TeamBar';
import TeamDetailsModal from './TeamDetailsModal';
import TeamTable from './TeamTable';
import './leaderboard.css';

/** embedded: inside the dashboard shell (links to Accounts); otherwise inside PublicShell. */
export default function LeaderboardPage({ embedded = false }) {
  const { isAuthenticated } = useAuth();
  const appData = useOptionalAppData();
  const tradingAccounts = appData?.tradingAccounts || [];
  // The public route has no AppDataProvider, so no account list to pick from.
  const canPickAccount = Boolean(appData);
  const lb = useLeaderboard({ onError: (message) => toast.error(message) });
  const [teamId, setTeamId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const teamsMode = TEAMS_ENABLED && lb.mode === 'teams';
  // The dashboard topbar already carries the page's h1; the public page has no other.
  const Title = embedded ? 'h2' : 'h1';

  let body;
  if (lb.loading) {
    body = (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">{leaderboardLoadingLabel(lb.mode)}</span>
        <Skeleton height={360} />
      </div>
    );
  } else if (lb.error) {
    body = (
      <GlassCard className="lb-error" title="Could not load leaderboard">
        <p className="v2-dim">{lb.error}</p>
        <p className="v2-dim">
          Run SQL schemas <code>backend/schema_leaderboard.sql</code>
          {TEAMS_ENABLED ? <> and <code>backend/schema_teams.sql</code></> : null}
          {' '}in Supabase SQL Editor.
        </p>
      </GlassCard>
    );
  } else if (teamsMode) {
    body = <TeamTable teams={lb.teams} onSelectTeam={setTeamId} />;
  } else {
    body = <GlobalTable entries={lb.entries} sort={lb.sort} siacMode={lb.siacMode} embedded={embedded} />;
  }

  return (
    <>
      <header className="lb-head">
        <div>
          <p className="lb-eyebrow">Community rankings</p>
          <Title className="lb-head__title">Leaderboard</Title>
          <p className="lb-head__sub">{leaderboardSubtitle(lb.mode)}</p>
        </div>
        <div className="lb-controls">
          {LEADERBOARD_MODES.length > 1 ? (
            <Seg label="Leaderboard type" options={LEADERBOARD_MODES} value={lb.mode} onChange={lb.setMode} />
          ) : null}
          {!teamsMode ? <Seg label="Sort by" options={LEADERBOARD_SORTS} value={lb.sort} onChange={lb.setSort} /> : null}
        </div>
      </header>

      {teamsMode && !lb.loading ? (
        <TeamBar
          isAuthenticated={isAuthenticated}
          userTeam={lb.userTeam}
          publishedAccounts={publishedTeamAccounts(tradingAccounts)}
          canChangeAccount={canPickAccount}
          leaving={lb.leaving}
          onChangeAccount={lb.changeTeamAccount}
          onViewTeam={() => setTeamId(lb.userTeam.teamId)}
          onLeave={() => setConfirmLeave(true)}
          onJoin={() => setJoinOpen(true)}
          onCreate={() => setCreateOpen(true)}
        />
      ) : null}

      {body}

      {TEAMS_ENABLED ? (
        <>
          <TeamDetailsModal teamId={teamId} open={Boolean(teamId)} onClose={() => setTeamId(null)} />
          <CreateTeamModal
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onSuccess={() => {
              setCreateOpen(false);
              lb.reloadTeams();
            }}
            tradingAccounts={tradingAccounts}
            canPickAccount={canPickAccount}
          />
          <JoinTeamModal
            open={joinOpen}
            onClose={() => setJoinOpen(false)}
            onSuccess={() => {
              setJoinOpen(false);
              lb.reloadTeams();
            }}
            teams={lb.teams}
            tradingAccounts={tradingAccounts}
            canPickAccount={canPickAccount}
          />
          <ConfirmModal
            open={confirmLeave}
            title="Leave your team?"
            message="Are you sure you want to leave your team?"
            confirmLabel="Leave team"
            busyLabel="Leaving…"
            tone="danger"
            onConfirm={async () => {
              await lb.leaveTeam();
              setConfirmLeave(false);
            }}
            onClose={() => setConfirmLeave(false)}
          />
        </>
      ) : null}
    </>
  );
}
