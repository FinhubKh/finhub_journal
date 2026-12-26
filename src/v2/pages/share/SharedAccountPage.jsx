import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LuActivity, LuCheck, LuShare2 } from 'react-icons/lu';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import { useBacktestCalendar } from '../../../hooks/useBacktestCalendar';
import { useSharedAccount } from '../../../hooks/useSharedAccount';
import { normalizePnlDenomination, pnlDenominationLabel } from '../../../lib/accounts';
import { V2_BASE } from '../../../lib/basePath';
import { computeOverviewMetrics } from '../../../lib/overviewMetrics';
import { breakdownFromTrades, tradeExtremesFromTrades } from '../../../lib/shareOverview';
import { SHARE_PAGE_SIZE, riskBadgeLabel, shareDateRange } from '../../../lib/shareView';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import BacktestCalendar from '../backtests/BacktestCalendar';
import Heatmap from '../backtests/Heatmap';
import BreakdownCard from '../overview/BreakdownCard';
import EquityCard from '../overview/EquityCard';
import HighlightsCard from '../overview/HighlightsCard';
import KpiRow from '../overview/KpiRow';
import RiskCard from '../overview/RiskCard';
import WinRateCard from '../overview/WinRateCard';
import Gate from './Gate';
import ShareTradesTable from './ShareTradesTable';
import '../backtests/backtests.css';
import '../overview/overview.css';
import './share.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'heatmap', label: 'Heatmap' },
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
  const [copied, setCopied] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const copyTimerRef = useRef(null);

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

  const dateRange = useMemo(() => shareDateRange(share.daily), [share.daily]);

  useEffect(() => {
    setLogoFailed(false);
  }, [share.account?.broker, share.account?.server, share.account?.name]);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const handleCopyLink = useCallback(async () => {
    const url = share.data?.shareUrl || (typeof window !== 'undefined' ? window.location.href : '');
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable in restricted contexts; ignore silently.
    }
  }, [share.data?.shareUrl]);

  if (share.loading) {
    return (
      <div className="sh-page" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading shared account…</span>
        <Skeleton height={88} />
        <Skeleton height={96} />
        <Skeleton height={340} />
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
  const brokerLogoUrl = account.broker || account.server || account.name
    ? resolveBrokerLogo(account.broker || account.name, account.server)
    : '';
  const showBrokerImg = Boolean(brokerLogoUrl) && !logoFailed && !brokerLogoUrl.endsWith('/other.svg');

  const metaParts = [
    pnlDenominationLabel(account.pnl_denomination),
    account.broker && account.broker.toLowerCase() !== String(account.name || '').trim().toLowerCase()
      ? account.broker
      : null,
    dateRange || null,
  ].filter(Boolean);

  return (
    <div className={`sh-page sh-page--${tab}`}>
      <header className="sh-header">
        <div className="sh-header__main">
          <div className="sh-header__title-row">
            <div className="sh-header__mark" aria-hidden="true">
              {showBrokerImg ? (
                <img
                  src={brokerLogoUrl}
                  alt=""
                  loading="eager"
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <LuActivity />
              )}
            </div>
            <h1 className="sh-header__name">{account.name}</h1>
            {risk ? <Badge tone="good">{risk}</Badge> : null}
          </div>

          <p className="sh-header__meta">
            <span>Shared by <strong>{owner.display_name}</strong></span>
            {metaParts.map((part) => (
              <span key={part} className="sh-header__sep">
                <span className="sh-dot" aria-hidden="true">·</span>
                <span>{part}</span>
              </span>
            ))}
          </p>
        </div>

        <button
          type="button"
          className={`sh-copy-btn${copied ? ' is-copied' : ''}`}
          onClick={handleCopyLink}
          aria-live="polite"
        >
          {copied ? <LuCheck aria-hidden="true" /> : <LuShare2 aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy link'}</span>
        </button>
      </header>

      <div className="sh-nav">
        <Seg label="Shared account views" options={TABS} value={tab} onChange={setTab} />
      </div>

      {!hasActivity ? (
        <GlassCard><p className="v2-empty">No trades on this account yet.</p></GlassCard>
      ) : (
        <div className="sh-panel">
          {share.tradesCapped && tab === 'log' ? (
            <p className="v2-glass sh-note">
              Showing the latest {trades.length.toLocaleString()} of {share.tradeCount.toLocaleString()} trades in the
              log. Summary stats and equity use the full account history.
            </p>
          ) : null}

          {tab === 'overview' && stats ? (
            <div className="sh-overview">
              <KpiRow m={m} denomination={denomination} />

              <div className="ov-row sh-overview__hero">
                <EquityCard daily={share.daily} denomination={denomination} />
                <WinRateCard
                  rate={m.trades > 0 ? Math.round(m.wr) : 0}
                  wins={m.wins}
                  losses={m.losses}
                  be={m.beCount}
                  avgWin={Number(stats?.avgWin) || 0}
                  avgLoss={Number(stats?.avgLoss) || 0}
                  denomination={denomination}
                />
              </div>

              {share.daily.length > 0 ? (
                <Heatmap
                  daily={share.daily}
                  denomination={denomination}
                  title="Monthly performance"
                  compact
                  headerAction={(
                    <button type="button" className="sh-link" onClick={() => setTab('heatmap')}>
                      Full heatmap →
                    </button>
                  )}
                />
              ) : null}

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
                      View all {share.tradeCount.toLocaleString('en-US')} trades →
                    </button>
                  )}
                >
                  <ShareTradesTable label="Recent trades" trades={recent} denomination={denomination} avgLoss={share.avgLoss} showSession={false} />
                  <Gated gate={<Gate feature="trade log" tradeCount={share.tradeCount} ownerName={owner.display_name} />}>
                    <ShareTradesTable placeholder denomination={denomination} showSession={false} />
                  </Gated>
                </GlassCard>
              ) : null}
            </div>
          ) : null}

          {tab === 'heatmap' ? (
            <div className="sh-heatmap">
              <Heatmap
                daily={share.daily}
                denomination={denomination}
                title="Monthly performance heatmap"
                showSummary
              />
            </div>
          ) : null}

          {tab === 'calendar' ? (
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
              className="sh-log"
              title="Trade history"
              actions={(
                <span className="v2-dim num">
                  {share.tradesCapped
                    ? `${trades.length.toLocaleString('en-US')} shown · ${share.tradeCount.toLocaleString('en-US')} total`
                    : `${trades.length.toLocaleString('en-US')} trades`}
                </span>
              )}
            >
              {isLoggedIn ? (
                <>
                  <ShareTradesTable label="Trade history" trades={share.pageTrades} denomination={denomination} avgLoss={share.avgLoss} />
                  <footer className="sh-foot">
                    <span className="num">
                      {trades.length > SHARE_PAGE_SIZE
                        ? `Showing ${share.pageStart + 1}–${Math.min(share.pageStart + SHARE_PAGE_SIZE, trades.length)} of ${trades.length}`
                        : `${trades.length} trade${trades.length === 1 ? '' : 's'}`}
                    </span>
                    {trades.length > SHARE_PAGE_SIZE ? (
                      <span className="sh-pager">
                        <Button disabled={share.pageSafe <= 1} onClick={() => share.setPage(share.pageSafe - 1)}>Previous</Button>
                        <span className="num">Page {share.pageSafe} / {share.totalPages}</span>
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
        </div>
      )}
    </div>
  );
}
