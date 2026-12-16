import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppDataProvider } from '../context/AppDataContext';
import { BasePathProvider } from '../context/BasePathContext';
import {
  adminAbsoluteUrl,
  isAdminHost,
  shouldRedirectAdminOffJournal,
} from '../lib/adminHost';
import { V2_BASE } from '../lib/basePath';
import { AdminRoute, GuestRoute, ProtectedRoute } from '../routes/guards';
import V2ErrorBoundary from './ErrorBoundary';
import useDocumentScroll from './lib/useDocumentScroll';
import V2Root from './V2Root';
import PublicShell from './shell/PublicShell';
import Spinner from './ui/Spinner';
import { V2_ADMIN } from './shell/nav';

const V2Dashboard = lazy(() => import('./V2Dashboard'));
const LandingPage = lazy(() => import('./pages/landing/LandingPage'));
const AuthPage = lazy(() => import('./pages/auth/AuthPage'));
const PricingPage = lazy(() => import('./pages/pricing/PricingPage'));
const LeaderboardPage = lazy(() => import('./pages/leaderboard/LeaderboardPage'));
const SharedAccountPage = lazy(() => import('./pages/share/SharedAccountPage'));
const SharedBacktestPage = lazy(() => import('./pages/share/SharedBacktestPage'));
const AdminPage = lazy(() => import('./pages/admin/AdminPage'));

/**
 * The admin console draws its own shell. One boundary for the whole console, not keyed by
 * pathname: each section has its own, so the loaded admin data survives a section switch.
 */
function AdminFrame({ children }) {
  return (
    <V2ErrorBoundary>
      <Suspense fallback={<Spinner />}>{children}</Suspense>
    </V2ErrorBoundary>
  );
}

/** A native v2 page that draws its own frame (no shell): just an error boundary and Suspense. */
function Bare({ children }) {
  const { pathname } = useLocation();
  useDocumentScroll();
  return (
    <V2ErrorBoundary key={pathname}>
      <Suspense fallback={<Spinner />}>{children}</Suspense>
    </V2ErrorBoundary>
  );
}

/** Journal host: bounce /v2/admin* to admin.finhubkh.com. */
function JournalAdminRedirect() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    window.location.replace(adminAbsoluteUrl(`${pathname}${search}${hash}`));
  }, [pathname, search, hash]);
  return <Spinner />;
}

function AdminHostRoutes() {
  return (
    <Routes>
      <Route path="login" element={<GuestRoute fallback={<Spinner />}><Bare><AuthPage /></Bare></GuestRoute>} />
      <Route
        path="admin/:section?"
        element={<AdminRoute fallback={<Spinner />}><AdminFrame><AdminPage /></AdminFrame></AdminRoute>}
      />
      <Route path="*" element={<Navigate to={V2_ADMIN} replace />} />
    </Routes>
  );
}

function JournalHostRoutes() {
  const bounceAdmin = shouldRedirectAdminOffJournal();
  return (
    <Routes>
      <Route index element={<Bare><LandingPage /></Bare>} />
      <Route path="login" element={<GuestRoute fallback={<Spinner />}><Bare><AuthPage /></Bare></GuestRoute>} />
      <Route path="pricing" element={<PublicShell><PricingPage /></PublicShell>} />
      <Route path="leaderboard" element={<PublicShell><LeaderboardPage /></PublicShell>} />
      <Route path="share/:token" element={<PublicShell><SharedAccountPage /></PublicShell>} />
      <Route path="share/backtest/:token" element={<PublicShell><SharedBacktestPage /></PublicShell>} />
      <Route
        path="dashboard/*"
        element={(
          <ProtectedRoute fallback={<Spinner />}>
            <AppDataProvider>
              <V2Dashboard />
            </AppDataProvider>
          </ProtectedRoute>
        )}
      />
      {bounceAdmin ? (
        <Route path="admin/*" element={<JournalAdminRedirect />} />
      ) : (
        <Route
          path="admin/:section?"
          element={<AdminRoute fallback={<Spinner />}><AdminFrame><AdminPage /></AdminFrame></AdminRoute>}
        />
      )}
      <Route path="*" element={<Navigate to={V2_BASE} replace />} />
    </Routes>
  );
}

export default function V2Routes() {
  return (
    <BasePathProvider base={V2_BASE}>
      <V2Root>
        {isAdminHost() ? <AdminHostRoutes /> : <JournalHostRoutes />}
      </V2Root>
    </BasePathProvider>
  );
}
