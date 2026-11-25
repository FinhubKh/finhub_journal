import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppDataProvider } from '../context/AppDataContext';
import { BasePathProvider } from '../context/BasePathContext';
import { V2_BASE } from '../lib/basePath';
import { AdminRoute, GuestRoute, ProtectedRoute } from '../routes/guards';
import ClassicInGlass from './ClassicInGlass';
import V2Root from './V2Root';
import PublicShell from './shell/PublicShell';

const V2Dashboard = lazy(() => import('./V2Dashboard'));
const LandingPage = lazy(() => import('../pages/LandingPage'));
const AuthPage = lazy(() => import('../pages/AuthPage'));
const LeaderboardPage = lazy(() => import('./pages/leaderboard/LeaderboardPage'));
const SharedAccountPage = lazy(() => import('./pages/share/SharedAccountPage'));
const SharedBacktestPage = lazy(() => import('./pages/share/SharedBacktestPage'));
const AdminPage = lazy(() => import('../pages/AdminPage'));

function Public({ children }) {
  return <ClassicInGlass variant="public">{children}</ClassicInGlass>;
}

export default function V2Routes() {
  return (
    <BasePathProvider base={V2_BASE}>
      <V2Root>
        <Routes>
          <Route index element={<Public><LandingPage /></Public>} />
          <Route path="login" element={<GuestRoute><Public><AuthPage /></Public></GuestRoute>} />
          <Route path="leaderboard" element={<PublicShell><LeaderboardPage /></PublicShell>} />
          <Route path="share/:token" element={<PublicShell><SharedAccountPage /></PublicShell>} />
          <Route path="share/backtest/:token" element={<PublicShell><SharedBacktestPage /></PublicShell>} />
          <Route
            path="dashboard/*"
            element={(
              <ProtectedRoute>
                <AppDataProvider>
                  <V2Dashboard />
                </AppDataProvider>
              </ProtectedRoute>
            )}
          />
          <Route path="admin" element={<AdminRoute><Public><AdminPage /></Public></AdminRoute>} />
          <Route path="*" element={<Navigate to={V2_BASE} replace />} />
        </Routes>
      </V2Root>
    </BasePathProvider>
  );
}
