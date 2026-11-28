import { useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppData } from '../../../context/AppDataContext';
import { useTradeExtremes } from '../../../hooks/useTradeExtremes';
import { viewPnlDenomination } from '../../../lib/accounts';
import { computeOverviewMetrics } from '../../../lib/overviewMetrics';
import V2ErrorBoundary from '../../ErrorBoundary';
import { V2_DASHBOARD } from '../../shell/nav';
import BreakdownCard from './BreakdownCard';
import EquityCard from './EquityCard';
import { EmptyOverview, GettingStarted } from './GettingStarted';
import HighlightsCard from './HighlightsCard';
import KpiRow from './KpiRow';
import NextEventsCard from './NextEventsCard';
import OverviewHeader from './OverviewHeader';
import OverviewSkeleton from './OverviewSkeleton';
import RiskCard from './RiskCard';
import SiacSection from './SiacSection';
import WinRateCard from './WinRateCard';
import './overview.css';

export default function OverviewPage() {
  const navigate = useNavigate();
  const siacRef = useRef(null);
  const {
    journalStats: stats,
    journalDaily: daily,
    journalBreakdown: breakdown,
    viewMode,
    activeAccountId,
    activeAccount,
    tradingAccounts,
    dataLoading,
    refreshTradingAccounts,
    setActiveAccountId,
    tradesEpoch,
  } = useAppData();

  const isAccountView = viewMode === 'account' && Boolean(activeAccount);
  const scopedAccountId = viewMode === 'account' && activeAccountId ? activeAccountId : null;
  const denomination = useMemo(() => viewPnlDenomination(viewMode, activeAccount), [viewMode, activeAccount]);
  const tradeExtremes = useTradeExtremes(scopedAccountId, tradingAccounts, tradesEpoch);
  const m = useMemo(() => computeOverviewMetrics({
    stats,
    daily,
    tradeExtremes,
    isAccountView,
    startingBalance: isAccountView ? activeAccount?.starting_balance : 0,
  }), [stats, daily, tradeExtremes, isAccountView, activeAccount]);

  const hasActivity = m.trades > 0 || m.deposits > 0 || m.withdrawals > 0;
  const go = (path) => navigate(`${V2_DASHBOARD}${path}`);
  // Below the first block (KPIs or Getting started) so it doesn't push the page down when it
  // loads, and in its own boundary so a failure hides only the card.
  const newsCard = (
    <V2ErrorBoundary fallback={null}>
      <NextEventsCard />
    </V2ErrorBoundary>
  );

  return (
    <>
      <OverviewHeader
        isAccountView={isAccountView}
        activeAccount={activeAccount}
        denomination={denomination}
        onOpenSiac={() => siacRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />

      {dataLoading ? (
        <OverviewSkeleton />
      ) : (
        <>
          {!hasActivity ? (
            viewMode === 'portfolio' || tradingAccounts.length === 0 ? (
              <GettingStarted
                firstAccount={tradingAccounts[0] || null}
                onAddAccount={() => go('/accounts?add=1')}
                onOpenAccount={(id) => go(`/accounts/${id}`)}
                onOpenLeaderboard={() => go('/leaderboard')}
                onOpenChecklist={() => go('/checklist')}
              />
            ) : (
              <EmptyOverview onOpenAccounts={() => go('/accounts')} />
            )
          ) : (
            <>
              <KpiRow m={m} denomination={denomination} />
              {newsCard}
              <div className="ov-row">
                <EquityCard daily={daily} denomination={denomination} />
                <WinRateCard rate={m.trades > 0 ? Math.round(m.wr) : 0} wins={m.wins} losses={m.losses} />
              </div>
              <div className="ov-row ov-row--3">
                <RiskCard m={m} denomination={denomination} />
                <HighlightsCard m={m} daily={daily} sessions={breakdown?.session} denomination={denomination} />
                <BreakdownCard breakdown={breakdown} denomination={denomination} />
              </div>
            </>
          )}
          {!hasActivity ? newsCard : null}

          {hasActivity || tradingAccounts.length > 0 ? (
            <SiacSection
              sectionRef={siacRef}
              isAccountView={isAccountView}
              account={activeAccount}
              accounts={tradingAccounts}
              daily={daily}
              maxDd={m.maxDd}
              onSelectAccount={setActiveAccountId}
              onChanged={refreshTradingAccounts}
            />
          ) : null}
        </>
      )}
    </>
  );
}
