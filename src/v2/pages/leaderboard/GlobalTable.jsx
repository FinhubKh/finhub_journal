import { Link } from 'react-router-dom';
import { accountTypeLabel, riskTrackLabel } from '../../../lib/accounts';
import { V2_BASE } from '../../../lib/basePath';
import { fmtPnlStrict, moneySymbol } from '../../../lib/format';
import { formatLeaderboardPf, leaderboardEmptyCopy, leaderboardPnlText } from '../../../lib/leaderboardView';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';
import Table from '../../ui/Table';

const SORT_COLUMNS = [
  { id: 'pnl', label: 'Net PnL' },
  { id: 'wr', label: 'Win rate' },
  { id: 'pf', label: 'PF' },
];

export default function GlobalTable({ entries, sort, siacMode, embedded }) {
  if (entries.length === 0) {
    const empty = leaderboardEmptyCopy(siacMode);
    return (
      <GlassCard className="lb-empty">
        <p className="lb-empty__title">{empty.title}</p>
        <p className="v2-dim">{empty.hint}</p>
        {embedded ? <Link className="v2-btn v2-btn--ghost" to={`${V2_DASHBOARD}/accounts`}>Go to Accounts</Link> : null}
      </GlassCard>
    );
  }

  return (
    <section className="v2-glass lb-card">
      <Table label={siacMode ? 'SIAC leaderboard' : 'Global leaderboard'} minWidth={760}>
        <thead>
          <tr>
            <th>#</th>
            <th>Trader</th>
            <th className="lb-hide-sm">Account</th>
            {SORT_COLUMNS.map((c) => (
              <th
                key={c.id}
                className={`is-num${sort === c.id ? ' lb-sorted' : ' lb-hide-sm'}`}
                aria-sort={sort === c.id ? 'descending' : undefined}
              >
                {c.label}
              </th>
            ))}
            <th className="is-num lb-hide-sm">Trades</th>
            <th className="is-num" aria-label="Profile" />
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const track = riskTrackLabel(e.riskTrack);
            return (
              <tr key={e.accountId} data-first={e.displayRank === 1 || undefined}>
                <td><span className="lb-rank" data-rank={e.displayRank <= 3 ? e.displayRank : undefined}>{e.displayRank}</span></td>
                <td className="lb-strong">
                  {e.displayName}
                  {/* Phones hide the Account column; its name moves under the trader. */}
                  <span className="lb-sm-only lb-sub">{e.accountName}</span>
                </td>
                <td className="lb-hide-sm">
                  <span className="lb-acct" style={{ '--lb-color': e.color || undefined }}>
                    <span className="lb-dot" aria-hidden="true" />
                    <span className="lb-acct__text">
                      <span className="lb-acct__name">{e.accountName}</span>
                      <span className="lb-acct__meta">
                        {accountTypeLabel(e.accountType)}
                        {siacMode && track !== 'Not set' ? <Badge tone="accent">{track}</Badge> : null}
                      </span>
                    </span>
                  </span>
                </td>
                <td className={`is-num${sort === 'pnl' ? '' : ' lb-hide-sm'}`}>
                  <span
                    className="lb-tone"
                    data-tone={e.totalPnl >= 0 ? 'good' : 'bad'}
                    title={moneySymbol(e.pnlDenomination) === '¢' ? `Cent account: ${fmtPnlStrict(e.totalPnl, 'cent')}` : undefined}
                  >
                    {leaderboardPnlText(e)}
                  </span>
                </td>
                <td className={`is-num${sort === 'wr' ? '' : ' lb-hide-sm'}`}>{e.winRate}%</td>
                <td className={`is-num${sort === 'pf' ? '' : ' lb-hide-sm'}`}>{formatLeaderboardPf(e.profitFactor)}</td>
                <td className="is-num lb-hide-sm">{e.tradeCount}</td>
                <td className="is-num">
                  {e.shareToken ? (
                    <Link className="lb-link" to={`${V2_BASE}/share/${e.shareToken}`}>
                      View<span className="sr-only"> {e.accountName}</span>
                    </Link>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </section>
  );
}
