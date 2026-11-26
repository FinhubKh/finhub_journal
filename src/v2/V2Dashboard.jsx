import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { TradeModalProvider } from '../context/TradeModalContext';
import ClassicInGlass from './ClassicInGlass';
import V2ErrorBoundary from './ErrorBoundary';
import V2Page from './V2Page';
import V2Shell from './shell/V2Shell';
import { DASHBOARD_ROUTES, V2_DASHBOARD, legacyTabToV2Path, toClassicTarget } from './shell/nav';
import TradeDetailModal from './shared/TradeDetailModal';

const V2Leaderboard = lazy(() => import('./pages/leaderboard/LeaderboardPage'));

function EmbeddedLeaderboard() {
  return <V2Leaderboard embedded />;
}

/** Native v2 pages. A page key listed here wins over its classic fallback in PAGES.
 *  fill: the page manages its own scrolling (e.g. a table that fills the height). */
const NATIVE_PAGES = {
  overview: { Component: lazy(() => import('./pages/overview/OverviewPage')), fill: false },
  log: { Component: lazy(() => import('./pages/log/LogPage')), fill: true },
  calendar: { Component: lazy(() => import('./pages/calendar/CalendarPage')), fill: false },
  backtests: { Component: lazy(() => import('./pages/backtests/BacktestsPage')), fill: false },
  backtestDetail: { Component: lazy(() => import('./pages/backtests/BacktestDetailPage')), fill: false },
  accounts: { Component: lazy(() => import('./pages/accounts/AccountsPage')), fill: false },
  accountDetail: { Component: lazy(() => import('./pages/accounts/AccountDetailPage')), fill: false },
  checklist: { Component: lazy(() => import('./pages/checklist/ChecklistPage')), fill: true },
  compound: { Component: lazy(() => import('./pages/compound/CompoundPage')), fill: false },
  leaderboard: { Component: EmbeddedLeaderboard, fill: false },
  settings: { Component: lazy(() => import('./pages/settings/SettingsPage')), fill: false },
};

/** page key (from DASHBOARD_ROUTES) → classic fallback component. Every dashboard page is native
 *  now, so this is empty; the ClassicInGlass branch below goes in Phase 6. */
const PAGES = {};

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
              const native = NATIVE_PAGES[page];
              const Classic = PAGES[page];
              return (
                <Route
                  key={path}
                  path={path}
                  element={native
                    ? <V2Page fill={native.fill}><native.Component /></V2Page>
                    : <ClassicInGlass fill={fill}><Classic /></ClassicInGlass>}
                />
              );
            })}
            {/* Absolute on purpose: RR7 resolves relative paths inside a splat route against the splat. */}
            <Route path="*" element={<Navigate to={`${V2_DASHBOARD}/overview`} replace />} />
          </Routes>
        </V2Shell>
      </V2ErrorBoundary>
      <TradeDetailModal />
    </TradeModalProvider>
  );
}
