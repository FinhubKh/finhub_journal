import { fmtPnlStrict } from '../../../lib/format';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Table from '../../ui/Table';

export default function TeamTable({ teams, onSelectTeam }) {
  if (teams.length === 0) {
    return (
      <GlassCard className="lb-empty">
        <p className="lb-empty__title">No teams have been created yet.</p>
        <p className="v2-dim">Be the first to create a team and start competing!</p>
      </GlassCard>
    );
  }

  return (
    <section className="v2-glass lb-card">
      <Table label="Team leaderboard" minWidth={760}>
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th className="lb-hide-sm">Leader</th>
            <th className="is-num lb-hide-sm">Members</th>
            <th className="is-num lb-hide-sm">Win rate</th>
            <th className="is-num lb-hide-sm">Trades</th>
            <th className="is-num lb-sorted" aria-sort="descending">Combined PnL</th>
            <th className="is-num lb-hide-sm" aria-label="Details" />
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.teamId} data-first={t.rank === 1 || undefined}>
              <td><span className="lb-rank" data-rank={t.rank <= 3 ? t.rank : undefined}>{t.rank}</span></td>
              <td>
                <button type="button" className="lb-team" style={{ '--lb-color': t.color || undefined }} onClick={() => onSelectTeam(t.teamId)}>
                  <span className="lb-dot" aria-hidden="true" />
                  <span>
                    <span className="lb-team__name">{t.teamName}</span>
                    <span className="lb-hide-sm"> <Badge>[{t.teamTag}]</Badge></span>
                    {t.description ? <span className="lb-team__desc">{t.description}</span> : null}
                  </span>
                </button>
              </td>
              <td className="lb-strong lb-hide-sm">{t.leaderName}</td>
              <td className="is-num lb-hide-sm">{t.memberCount}</td>
              <td className="is-num lb-hide-sm">{t.winRate}%</td>
              <td className="is-num lb-hide-sm">{t.tradeCount}</td>
              <td className="is-num">
                <span className="lb-tone" data-tone={t.totalPnl >= 0 ? 'good' : 'bad'}>{fmtPnlStrict(t.totalPnl)}</span>
              </td>
              {/* Phones: the team name (a button) opens the same details, so this column hides. */}
              <td className="is-num lb-hide-sm">
                <Button onClick={() => onSelectTeam(t.teamId)}>
                  View team<span className="sr-only"> {t.teamName}</span>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}
