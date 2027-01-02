import { Suspense, lazy, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAppData } from '../../../context/AppDataContext';
import { useTradeExtremes } from '../../../hooks/useTradeExtremes';
import { viewPnlDenomination } from '../../../lib/accounts';
import { computeOverviewMetrics } from '../../../lib/overviewMetrics';
import { overviewEdgeLine } from '../../../lib/overviewHealth';
import { OVERVIEW_TABS, overviewTabFromParam } from '../../../lib/overviewTabs';
import { SIAC_ENABLED } from '../../../lib/siacView';
import { V2_DASHBOARD } from '../../shell/nav';
import Seg from '../../ui/Seg';
import Spinner from '../../ui/Spinner';
import Heatmap from '../backtests/Heatmap';
import '../backtests/backtests.css';
import BreakdownCard from './BreakdownCard';
import EquityCard from './EquityCard';
import { EmptyOverview, GettingStarted } from './GettingStarted';
import HighlightsCard from './HighlightsCard';
import KpiRow from './KpiRow';
import OverviewHeader from './OverviewHeader';
import OverviewSkeleton from './OverviewSkeleton';
import RiskCard from './RiskCard';
import SiacSection from './SiacSection';
import WinRateCard from './WinRateCard';
import AccountCompareCard from './AccountCompareCard';
import { accountBroker, portfolioBrokers } from './overviewBrokers';
import useBrokerServers from './useOverviewBrokers';
import './overview.css';

const CalendarPage = lazy(() => import('../calendar/CalendarPage'));

export default function OverviewPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = overviewTabFromParam(params.get('view'));
  function selectTab(next) {
    const p = new URLSearchParams(params);
    if (next === 'overview') p.delete('view');
    else p.set('view', next);
    setParams(p, { replace: true });
  }
  const {
    journalStats: stats,
    journalDaily: daily,
    journalBreakdown: breakdown,
    journalAccounts,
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
  const brokerServers = useBrokerServers(tradingAccounts);
  const brokers = useMemo(() => {
    if (!isAccountView) return portfolioBrokers(tradingAccounts, brokerServers);
    const one = accountBroker(activeAccount, brokerServers[activeAccount.id]);
    return one ? [one] : [];
  }, [isAccountView, activeAccount, tradingAccounts, brokerServers]);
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
  const portfolioScope = !isAccountView;
  const edgeLine = !dataLoading && hasActivity && m.trades > 0
    ? overviewEdgeLine({
      trades: m.trades,
      wr: m.wr,
      totalPnl: m.totalPnl,
      avgWin: Number(stats?.avgWin) || 0,
      avgLoss: Number(stats?.avgLoss) || 0,
      expectancy: m.expectancy,
      denomination,
    })
    : null;

  return (
    <>
      <OverviewHeader
        isAccountView={isAccountView}
        activeAccount={activeAccount}
        denomination={denomination}
        brokers={brokers}
        edgeLine={edgeLine}
        tabs={<Seg label="Overview views" options={OVERVIEW_TABS} value={tab} onChange={selectTab} />}
      />

      {tab === 'calendar' ? (
        <Suspense fallback={<Spinner />}>
          <CalendarPage />
        </Suspense>
      ) : tab === 'heatmap' ? (
        dataLoading ? <OverviewSkeleton /> : <Heatmap daily={daily} denomination={denomination} />
      ) : dataLoading ? (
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
                onOpenChart={() => go('/chart')}
              />
            ) : (
              <EmptyOverview onOpenAccounts={() => go('/accounts')} />
            )
          ) : (
            <>
              <KpiRow m={m} denomination={denomination} portfolioScope={portfolioScope} />
              <div className="ov-row">
                <EquityCard daily={daily} denomination={denomination} />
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
              <div className="ov-row ov-row--3">
                <RiskCard m={m} denomination={denomination} portfolioScope={portfolioScope} />
                <HighlightsCard m={m} daily={daily} sessions={breakdown?.session} denomination={denomination} portfolioScope={portfolioScope} />
                <BreakdownCard breakdown={breakdown} denomination={denomination} />
              </div>
              {portfolioScope && !SIAC_ENABLED ? (
                <AccountCompareCard
                  journalAccounts={journalAccounts}
                  tradingAccounts={tradingAccounts}
                  servers={brokerServers}
                  onSelectAccount={(id) => {
                    setActiveAccountId(id);
                    document.querySelector('.ov-head')?.scrollIntoView({ block: 'start' });
                  }}
                />
              ) : null}
            </>
          )}

          {SIAC_ENABLED && (hasActivity || tradingAccounts.length > 0) ? (
            <SiacSection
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
