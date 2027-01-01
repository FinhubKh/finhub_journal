import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { TradeModalProvider } from '../context/TradeModalContext';
import V2ErrorBoundary from './ErrorBoundary';
import V2Page from './V2Page';
import { SideChatProvider } from './shell/SideChatContext';
import V2Shell from './shell/V2Shell';
import { DASHBOARD_ROUTES, V2_DASHBOARD, legacyTabToV2Path } from './shell/nav';
import TradeDetailModal from './shared/TradeDetailModal';

const V2Leaderboard = lazy(() => import('./pages/leaderboard/LeaderboardPage'));

function EmbeddedLeaderboard() {
  return <V2Leaderboard embedded />;
}

/** Old /backtests[/:id] links open the same strategy under /strategy-lab. */
function StrategyLabRedirect() {
  const rest = useParams()['*'];
  return <Navigate to={`${V2_DASHBOARD}/strategy-lab${rest ? `/${rest}` : ''}`} replace />;
}

/** /technical-analysis opens the default sub-tool (/technical-analysis/atr), keeping query params. */
function TechnicalAnalysisRedirect() {
  const { search } = useLocation();
  return <Navigate to={`${V2_DASHBOARD}/technical-analysis/atr${search}`} replace />;
}

/** The v2 page for each DASHBOARD_ROUTES page key.
 *  fill: the page manages its own scrolling (e.g. a table that fills the height). */
const NATIVE_PAGES = {
  overview: { Component: lazy(() => import('./pages/overview/OverviewPage')), fill: false },
  log: { Component: lazy(() => import('./pages/log/LogPage')), fill: true },
  journalBook: { Component: lazy(() => import('./pages/journal-book/JournalBookPage')), fill: true },
  coach: { Component: lazy(() => import('./pages/coach/CoachPage')), fill: true },
  calendar: { Component: lazy(() => import('./pages/calendar/CalendarPage')), fill: true },
  charts: { Component: lazy(() => import('./pages/chart/ChartsPage')), fill: true },
  news: { Component: lazy(() => import('./pages/news/NewsPage')), fill: false },
  predictionDetail: { Component: lazy(() => import('./pages/news/PredictionDetailPage')), fill: true },
  macro: { Component: lazy(() => import('./pages/macro/MacroPage')), fill: false },
  technicalAnalysisAtr: { Component: lazy(() => import('./pages/technical-analysis/TechnicalAnalysisPage')), fill: false },
  technicalAnalysisSessions: { Component: lazy(() => import('./pages/technical-analysis/SessionsPage')), fill: false },
  technicalAnalysis: { Component: TechnicalAnalysisRedirect, fill: false },
  backtests: { Component: lazy(() => import('./pages/backtests/BacktestsPage')), fill: false },
  manualReplay: { Component: lazy(() => import('./pages/backtests/ManualReplayPage')), fill: true },
  autoBacktest: { Component: lazy(() => import('./pages/backtests/AutoBacktestPage')), fill: false },
  strategyCompare: { Component: lazy(() => import('./pages/backtests/StrategyComparePage')), fill: true },
  backtestDetail: { Component: lazy(() => import('./pages/backtests/BacktestDetailPage')), fill: true },
  strategyLabRedirect: { Component: StrategyLabRedirect, fill: false },
  accounts: { Component: lazy(() => import('./pages/accounts/AccountsPage')), fill: false },
  accountDetail: { Component: lazy(() => import('./pages/accounts/AccountDetailPage')), fill: false },
  terminalAccounts: { Component: lazy(() => import('./pages/chart/TerminalAccountsPage')), fill: false },
  terminalCopy: { Component: lazy(() => import('./pages/chart/CopyTraderPage')), fill: false },
  chart: { Component: lazy(() => import('./pages/chart/ChartPage')), fill: true },
  chartRedirect: { Component: () => <Navigate to={`${V2_DASHBOARD}/chart`} replace />, fill: true },
  compound: { Component: lazy(() => import('./pages/compound/CompoundPage')), fill: false },
  leaderboard: { Component: EmbeddedLeaderboard, fill: false },
  settings: { Component: lazy(() => import('./pages/settings/SettingsPage')), fill: false },
};

/** Classic code navigates to /dashboard with state.tab; turn that into a real v2 URL. */
function LegacyTabRedirect() {
  const { state } = useLocation();
  return <Navigate to={legacyTabToV2Path(state?.tab, state?.section)} replace />;
}

export default function V2Dashboard() {
  return (
    <TradeModalProvider>
      <SideChatProvider>
        {/* Not keyed by pathname: that would remount the whole shell on every navigation. */}
        <V2ErrorBoundary>
          <V2Shell>
            <Routes>
              <Route index element={<LegacyTabRedirect />} />
              {DASHBOARD_ROUTES.map(({ path, page }) => {
                const { Component, fill } = NATIVE_PAGES[page];
                return <Route key={path} path={path} element={<V2Page fill={fill}><Component /></V2Page>} />;
              })}
              {/* Absolute on purpose: RR7 resolves relative paths inside a splat route against the splat. */}
              <Route path="*" element={<Navigate to={`${V2_DASHBOARD}/overview`} replace />} />
            </Routes>
          </V2Shell>
        </V2ErrorBoundary>
        <TradeDetailModal />
      </SideChatProvider>
    </TradeModalProvider>
  );
}
