import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import TradeModal from '../components/modals/TradeModal';
import { TradeModalProvider } from '../context/TradeModalContext';
import ClassicInGlass from './ClassicInGlass';
import V2ErrorBoundary from './ErrorBoundary';
import V2Shell from './shell/V2Shell';
import { DASHBOARD_ROUTES, V2_DASHBOARD, legacyTabToV2Path, toClassicTarget } from './shell/nav';

const LeaderboardPage = lazy(() => import('../pages/LeaderboardPage'));

function EmbeddedLeaderboard() {
  return <LeaderboardPage embedded />;
}

/** page key (from DASHBOARD_ROUTES) → component. Swap entries for native v2 pages phase by phase. */
const PAGES = {
  overview: lazy(() => import('../pages/OverviewPage')),
  log: lazy(() => import('../pages/LogPage')),
  calendar: lazy(() => import('../pages/CalendarPage')),
  checklist: lazy(() => import('../pages/ChecklistPage')),
  compound: lazy(() => import('../pages/CompoundingPage')),
  leaderboard: EmbeddedLeaderboard,
  settings: lazy(() => import('../pages/SettingsPage')),
  accounts: lazy(() => import('../pages/AccountsPage')),
  accountDetail: lazy(() => import('../pages/AccountDetailPage')),
  backtests: lazy(() => import('../pages/BacktestsPage')),
  backtestDetail: lazy(() => import('../pages/BacktestDetailPage')),
};

/** Classic code navigates to /dashboard with state.tab; turn that into a real v2 URL. */
function LegacyTabRedirect() {
  const { state } = useLocation();
  return <Navigate to={legacyTabToV2Path(state?.tab, state?.section)} replace />;
}

export default function V2Dashboard() {
  const { pathname } = useLocation();
  return (
    <TradeModalProvider>
      {/* Not keyed by pathname: that would remount the whole shell on every navigation. */}
      <V2ErrorBoundary classicTarget={toClassicTarget(pathname)}>
        <V2Shell>
          <Routes>
            <Route index element={<LegacyTabRedirect />} />
            {DASHBOARD_ROUTES.map(({ path, page, fill }) => {
              const Page = PAGES[page];
              return (
                <Route
                  key={path}
                  path={path}
                  element={<ClassicInGlass fill={fill}><Page /></ClassicInGlass>}
                />
              );
            })}
            {/* Absolute on purpose: RR7 resolves relative paths inside a splat route against the splat. */}
            <Route path="*" element={<Navigate to={`${V2_DASHBOARD}/overview`} replace />} />
          </Routes>
        </V2Shell>
      </V2ErrorBoundary>
      <TradeModal />
    </TradeModalProvider>
  );
}
