import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useBacktestCalendar } from '../../../hooks/useBacktestCalendar';
import { useSharedAccount } from '../../../hooks/useSharedAccount';
import { V2_BASE } from '../../../lib/basePath';
import { normalizePnlDenomination } from '../../../lib/accounts';
import { computeOverviewMetrics } from '../../../lib/overviewMetrics';
import { SHARE_PAGE_SIZE, riskBadgeLabel, shareSubtitle } from '../../../lib/shareView';
import { breakdownFromTrades, tradeExtremesFromTrades } from '../../../lib/shareOverview';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import BacktestCalendar from '../backtests/BacktestCalendar';
import BreakdownCard from '../overview/BreakdownCard';
import EquityCard from '../overview/EquityCard';
import HighlightsCard from '../overview/HighlightsCard';
import KpiRow from '../overview/KpiRow';
import RiskCard from '../overview/RiskCard';
import WinRateCard from '../overview/WinRateCard';
import Gate from './Gate';
import ShareTradesTable from './ShareTradesTable';
import '../overview/overview.css';
import './share.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'log', label: 'Trade log' },
];

// A stable reference: a fresh `[]` each render would rebuild the guest calendar's buckets every time.
const NO_DAILY = [];

/** A data-free blurred placeholder with the sign-up gate on top. */
function Gated({ tall = false, gate, children }) {
  return (
    <div className={`sh-gated${tall ? ' sh-gated--tall' : ''}`}>
      <div className="sh-gated__blur" aria-hidden="true" inert>{children}</div>
      <div className="sh-gated__fade" aria-hidden="true" />
      {gate}
    </div>
  );
}

export default function SharedAccountPage() {
  const { token } = useParams();
  const share = useSharedAccount(token);
  const [tab, setTab] = useState('overview');
  const denomination = normalizePnlDenomination(share.account?.pnl_denomination);
  // Read-only calendar (signed in) over the share's daily rows; guests see an empty, blurred one.
  const cal = useBacktestCalendar({
    daily: share.isLoggedIn ? share.daily : NO_DAILY,
    loading: share.loading,
    denomination,
  });

  const tradeExtremes = useMemo(() => tradeExtremesFromTrades(share.trades), [share.trades]);
  const breakdown = useMemo(() => breakdownFromTrades(share.trades), [share.trades]);
  const m = useMemo(() => computeOverviewMetrics({
    stats: share.stats,
    daily: share.daily,
    tradeExtremes,
    isAccountView: true,
    startingBalance: share.account?.starting_balance,
  }), [share.stats, share.daily, tradeExtremes, share.account?.starting_balance]);

  if (share.loading) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading shared account…</span>
        <Skeleton height={420} />
      </div>
    );
  }

  if (share.error || !share.data) {
    return (
      <GlassCard className="sh-unavailable">
        <h1 className="v2-card__title">Link unavailable</h1>
        <p className="v2-dim">{share.error || 'Not found.'}</p>
        <Link className="v2-btn v2-btn--ghost" to={V2_BASE}>Back to FinHub Journal</Link>
      </GlassCard>
    );
  }

  const { account, owner, stats, trades, isLoggedIn } = share;
  const risk = riskBadgeLabel(account);
  const recent = trades.slice(0, 3);
  const hasActivity = Boolean(stats) || trades.length > 0;

  return (
    <>
      <header className="sh-head">
        <div>
          <p className="sh-eyebrow">Shared trading account</p>
          <h1 className="sh-title">
            {account.name}
            {risk ? <Badge tone="good">{risk}</Badge> : null}
          </h1>
          <p className="sh-sub">
            Shared by <strong>{owner.display_name}</strong> · {shareSubtitle(account)}
          </p>
        </div>
        <Seg label="Shared account views" options={TABS} value={tab} onChange={setTab} />
      </header>

      {!hasActivity ? (
        <GlassCard><p className="v2-empty">No trades on this account yet.</p></GlassCard>
      ) : (
        <>
          {share.tradesCapped ? (
            <p className="v2-glass sh-note">
              Showing the latest {trades.length.toLocaleString()} of {share.tradeCount.toLocaleString()} trades in the
              log. Summary stats and equity use the full account history.
            </p>
          ) : null}

          {tab === 'overview' && stats ? (
            <>
              <KpiRow m={m} denomination={denomination} />
              <div className="ov-row">
                <EquityCard daily={share.daily} denomination={denomination} />
                <WinRateCard rate={m.trades > 0 ? Math.round(m.wr) : 0} wins={m.wins} losses={m.losses} />
              </div>
              <div className="ov-row ov-row--3">
                <RiskCard m={m} denomination={denomination} />
                <HighlightsCard m={m} daily={share.daily} sessions={breakdown.session} denomination={denomination} />
                <BreakdownCard breakdown={breakdown} denomination={denomination} />
              </div>
              {!isLoggedIn ? (
                <GlassCard
                  title="Recent trades"
                  actions={(
                    <button type="button" className="sh-link" onClick={() => setTab('log')}>
                      View all {share.tradeCount} trades →
                    </button>
                  )}
                >
                  <ShareTradesTable label="Recent trades" trades={recent} denomination={denomination} avgLoss={share.avgLoss} showSession={false} />
                  <Gated gate={<Gate feature="trade log" tradeCount={share.tradeCount} ownerName={owner.display_name} />}>
                    <ShareTradesTable placeholder denomination={denomination} showSession={false} />
                  </Gated>
                </GlassCard>
              ) : null}
            </>
          ) : null}

          {tab === 'calendar' ? (
            // Do not wrap the year grid in GlassCard: cal-page--year uses flex + 1fr rows
            // that collapse inside an overflow-hidden card and smear the day cells.
            <div className="sh-cal">
              {isLoggedIn ? (
                <BacktestCalendar cal={cal} />
              ) : (
                <Gated tall gate={<Gate feature="calendar" ownerName={owner.display_name} />}>
                  <BacktestCalendar cal={cal} />
                </Gated>
              )}
            </div>
          ) : null}

          {tab === 'log' ? (
            <GlassCard
              title="Trade history"
              actions={(
                <span className="v2-dim">
                  {share.tradesCapped ? `${trades.length} shown · ${share.tradeCount} total` : `${trades.length} trades`}
                </span>
              )}
            >
              {isLoggedIn ? (
                <>
                  <ShareTradesTable label="Trade history" trades={share.pageTrades} denomination={denomination} avgLoss={share.avgLoss} />
                  <footer className="sh-foot">
                    <span>
                      {trades.length > SHARE_PAGE_SIZE
                        ? `Showing ${share.pageStart + 1}–${Math.min(share.pageStart + SHARE_PAGE_SIZE, trades.length)} of ${trades.length}`
                        : `${trades.length} trade${trades.length === 1 ? '' : 's'}`}
                    </span>
                    {trades.length > SHARE_PAGE_SIZE ? (
                      <span className="sh-pager">
                        <Button disabled={share.pageSafe <= 1} onClick={() => share.setPage(share.pageSafe - 1)}>Previous</Button>
                        <span>Page {share.pageSafe} / {share.totalPages}</span>
                        <Button disabled={share.pageSafe >= share.totalPages} onClick={() => share.setPage(share.pageSafe + 1)}>Next</Button>
                      </span>
                    ) : null}
                  </footer>
                </>
              ) : (
                <>
                  <ShareTradesTable label="Trade history" trades={recent} denomination={denomination} avgLoss={share.avgLoss} showLot={false} />
                  <Gated gate={<Gate feature="trade log" tradeCount={share.tradeCount} />}>
                    <ShareTradesTable placeholder denomination={denomination} showLot={false} />
                  </Gated>
                </>
              )}
            </GlassCard>
          ) : null}
        </>
      )}
    </>
  );
}
