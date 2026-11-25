import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { ToastContainer } from 'react-toastify';
import { useAuth } from './context/AuthContext';
import { AppDataProvider } from './context/AppDataContext';

import { useTheme } from './context/ThemeContext';
import { AdminRoute, GuestRoute, ProtectedRoute, RouteFallback } from './routes/guards';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const PublicSharePage = lazy(() => import('./pages/PublicSharePage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const PublicBacktestPage = lazy(() => import('./pages/PublicBacktestPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const V2Routes = lazy(() => import('./v2/routes'));

function AppChrome({ children }) {
  const { theme } = useTheme();
  return (
    <>
      <div id="confetti-container" aria-hidden="true" />
      <ToastContainer
        position="top-right"
        autoClose={2500}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnFocusLoss
        pauseOnHover
        draggable
        theme={theme === 'dark' ? 'dark' : 'light'}
      />
      {children}
    </>
  );
}

export default function App() {
  const { ready } = useAuth();

  return (
    !ready ? <RouteFallback /> : (
      <BrowserRouter>
        <AppChrome>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/share/:token" element={<PublicSharePage />} />
              <Route path="/share/backtest/:token" element={<PublicBacktestPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/login" element={<GuestRoute><AuthPage /></GuestRoute>} />
              <Route
                path="/dashboard/*"
                element={(
                  <ProtectedRoute>
                    <AppDataProvider>
                      <DashboardPage />
                    </AppDataProvider>
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/admin"
                element={(
                  <AdminRoute>
                    <AdminPage />
                  </AdminRoute>
                )}
              />
              <Route path="/v2/*" element={<V2Routes />} />
              <Route path="/app" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AppChrome>
      </BrowserRouter>
    )
  );
}
