import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { ToastContainer } from 'react-toastify';
import { useAuth } from './context/AuthContext';
import { useTheme } from './context/ThemeContext';
import { V2_BASE, joinBase } from './lib/basePath';
import { RouteFallback } from './routes/guards';

const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const V2Routes = lazy(() => import('./v2/routes'));
const SetPasswordPage = lazy(() => import('./v2/pages/auth/SetPasswordPage'));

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

/**
 * The classic design is retired: every old URL (/, /login, /dashboard/*, /admin, /leaderboard,
 * /share/*) opens the same page under /v2. Query, hash and router state are kept, so old
 * bookmarks, share links, OAuth callbacks and classic `state.tab` navigations still land right.
 */
function ToV2({ to }) {
  const { pathname, search, hash, state } = useLocation();
  return <Navigate to={`${joinBase(V2_BASE, to ?? pathname)}${search}${hash}`} state={state} replace />;
}

export default function App() {
  const { ready, passwordSetup } = useAuth();

  return (
    !ready ? <RouteFallback /> : (
      <BrowserRouter>
        <AppChrome>
          <Suspense fallback={<RouteFallback />}>
            {/* Replaces the routes, so no guard or host redirect can skip the recovery step. */}
            {passwordSetup ? <SetPasswordPage /> : (
            <Routes>
              <Route path="/v2/*" element={<V2Routes />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/app" element={<ToV2 to="/dashboard" />} />
              <Route path="*" element={<ToV2 />} />
            </Routes>
            )}
          </Suspense>
        </AppChrome>
      </BrowserRouter>
    )
  );
}
