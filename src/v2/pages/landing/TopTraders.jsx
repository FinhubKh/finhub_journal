import { Link } from 'react-router-dom';
import { useLeaderboard } from '../../../hooks/useLeaderboard';
import { V2_BASE } from '../../../lib/basePath';
import { landingTopTraders, leaderboardPnlText } from '../../../lib/leaderboardView';
import Skeleton from '../../ui/Skeleton';
import '../leaderboard/leaderboard.css';

/**
 * Top published accounts (global, by net PnL) as a landing teaser: profitable ones only, one per
 * trader, amounts in USD. Links to the full leaderboard.
 */
export default function TopTraders() {
  const lb = useLeaderboard();
  const top = landingTopTraders(lb.entries, 5);

  let body;
  if (lb.loading) {
    body = (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading top traders…</span>
        <Skeleton height={310} />
      </div>
    );
  } else if (lb.error) body = <p className="v2-empty">Leaderboard is unavailable right now.</p>;
  else if (top.length === 0) body = <p className="v2-empty">No published accounts qualify yet. Be the first to publish and claim the top spot.</p>;
  else {
    body = (
      <ol className="v2-glass ld-traders" aria-label="Top profitable traders by net PnL">
        {top.map((e) => (
          <li key={e.accountId} className="ld-trader">
            <span className="lb-rank" data-rank={e.displayRank <= 3 ? e.displayRank : undefined}>{e.displayRank}</span>
            <span className="ld-trader__who">
              {e.shareToken ? (
                <Link className="ld-trader__name" to={`${V2_BASE}/share/${e.shareToken}`}>{e.displayName}</Link>
              ) : (
                <span className="ld-trader__name">{e.displayName}</span>
              )}
              <span className="ld-trader__acct">{e.accountName}</span>
            </span>
            <span className="ld-trader__wr">{e.winRate}% WR</span>
            <span className="ld-tone num" data-tone="good">{leaderboardPnlText(e)}</span>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <section id="leaderboard" className="ld-section">
      <div className="ld-wrap">
        <div className="ld-center">
          <p className="ld-eyebrow">Community</p>
          <h2 className="ld-h2">Who is on top</h2>
          <p className="ld-lead">Live rankings from traders who publish their accounts. Open any profile to see the full journal.</p>
        </div>
        {body}
        <p className="ld-center ld-more">
          <Link className="ld-link" to={`${V2_BASE}/leaderboard`}>View full leaderboard →</Link>
        </p>
      </div>
    </section>
  );
}
