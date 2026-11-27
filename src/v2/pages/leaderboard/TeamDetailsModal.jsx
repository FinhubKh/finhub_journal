import { Link } from 'react-router-dom';
import { useTeamDetails } from '../../../hooks/useTeamDetails';
import { V2_BASE } from '../../../lib/basePath';
import { TEAM_DETAILS_COPY } from '../../../lib/teams';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Modal from '../../ui/Modal';
import Skeleton from '../../ui/Skeleton';
import Table from '../../ui/Table';
import './teams.css';

/** A team's banner, totals and member rankings. Members with a public account link to it. */
export default function TeamDetailsModal({ teamId, open, onClose }) {
  const d = useTeamDetails({ teamId, open });
  const ready = !d.loading && !d.error && d.team;
  const stats = [
    { label: 'Total PnL', value: d.summary.pnlLabel, tone: d.summary.pnlTone },
    { label: 'Members', value: d.summary.memberCount },
    { label: 'Avg win rate', value: `${d.summary.avgWinRate}%` },
    { label: 'Total trades', value: d.summary.totalTrades },
  ];

  let body;
  if (d.loading) {
    body = (
      <div className="tm-loading" aria-busy="true" aria-live="polite">
        <span className="sr-only">{TEAM_DETAILS_COPY.loading}</span>
        <Skeleton height={96} />
        <Skeleton height={64} />
        <Skeleton height={160} />
      </div>
    );
  } else if (!ready) {
    body = <p className="tm-error" role="alert">{d.error}</p>;
  } else {
    body = (
      <>
        <section className="tm-hero" style={{ '--tm-color': d.team.color || undefined }}>
          <span className="tm-hero__mark" aria-hidden="true" />
          <div className="tm-hero__text">
            <Badge>[{d.team.tag}]</Badge>
            {d.team.description ? <p className="tm-hero__desc">{d.team.description}</p> : null}
            {d.team.inviteCode ? (
              <div className="tm-invite">
                <span className="tm-invite__label">Invite code</span>
                <code className="tm-invite__code">{d.team.inviteCode}</code>
                <Button onClick={() => void d.copyInviteCode()}>{d.copyLabel}</Button>
                <span className="sr-only" role="status">{d.copyState ? d.copyLabel : ''}</span>
              </div>
            ) : null}
          </div>
        </section>

        <dl className="tm-stats">
          {stats.map((s) => (
            <div key={s.label} className="tm-stat" data-tone={s.tone}>
              <dt>{s.label}</dt>
              <dd className="num">{s.value}</dd>
            </div>
          ))}
        </dl>

        <h3 className="tm-section">Team member rankings</h3>
        {d.rows.length === 0 ? (
          <p className="tm-empty">{TEAM_DETAILS_COPY.empty}</p>
        ) : (
          <div className="tm-table">
            <Table label="Team member rankings" minWidth={620}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Trader</th>
                  <th>Account</th>
                  <th className="is-num">Win rate</th>
                  <th className="is-num">Trades</th>
                  <th className="is-num">Net PnL</th>
                  <th className="is-num" aria-label="Profile" />
                </tr>
              </thead>
              <tbody>
                {d.rows.map((m) => (
                  <tr key={m.key}>
                    <td><span className="lb-rank" data-rank={m.rank <= 3 ? m.rank : undefined}>{m.rank}</span></td>
                    <td>
                      <span className="tm-trader">
                        <span className="tm-trader__name">{m.displayName}</span>
                        {m.isLeader ? <Badge tone="accent">Leader</Badge> : null}
                      </span>
                    </td>
                    <td>
                      {m.accountName ? (
                        <span>
                          <span className="tm-acct">{m.accountName}</span>
                          {' '}
                          <span className="tm-faint">({m.accountType})</span>
                        </span>
                      ) : (
                        <span className="tm-faint tm-faint--none">{TEAM_DETAILS_COPY.noAccount}</span>
                      )}
                    </td>
                    <td className="is-num">{m.winRate}%</td>
                    <td className="is-num">{m.tradeCount}</td>
                    <td className="is-num">
                      <span className="lb-tone" data-tone={m.pnlTone}>{m.pnlLabel}</span>
                    </td>
                    <td className="is-num">
                      {m.shareToken ? (
                        <Link className="lb-link" to={`${V2_BASE}/share/${m.shareToken}`}>
                          View<span className="sr-only"> {m.displayName}</span>
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={ready ? d.team.name : 'Team details'}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="tm-details">{body}</div>
    </Modal>
  );
}
