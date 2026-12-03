import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppPath } from '../context/BasePathContext';
import {
  goAdminConsole,
  goJournalDashboard,
  isAdminHost,
  journalAbsoluteUrl,
} from '../lib/adminHost';
import { postLoginDestination } from '../lib/postLoginDestination';

export function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-zinc-50 dark:bg-zinc-950">
      <span
        className="inline-block h-9 w-9 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600"
        aria-hidden
      />
      <span className="sr-only">Loading</span>
    </div>
  );
}

/** Hard-navigate once when the destination is on another host. */
function ExternalRedirect({ href, fallback = <RouteFallback /> }) {
  useEffect(() => {
    if (href) window.location.replace(href);
  }, [href]);
  return fallback;
}

/** True while we must not decide admin vs trader redirect yet. */
function waitingForProfile({ isAuthenticated, profileLoading, profile }) {
  return isAuthenticated && (profileLoading || !profile);
}

/** Each guard shows `fallback` while auth or the profile loads; classic keeps RouteFallback, v2 passes its spinner. */
export function ProtectedRoute({ children, fallback = <RouteFallback /> }) {
  const { isAuthenticated, ready, profileLoading, profile } = useAuth();
  const appPath = useAppPath();
  if (!ready || waitingForProfile({ isAuthenticated, profileLoading, profile })) return fallback;
  if (!isAuthenticated) return <Navigate to={appPath('/login')} replace />;
  // Admins may open the trader dashboard too; the account menu links between the two.
  // On the admin host, traders (and anyone hitting dashboard) belong on journal.
  if (isAdminHost()) {
    const href = journalAbsoluteUrl('/v2/dashboard');
    if (href.startsWith('http')) return <ExternalRedirect href={href} fallback={fallback} />;
    return <Navigate to={href} replace />;
  }
  return children;
}

export function GuestRoute({ children, fallback = <RouteFallback /> }) {
  const { isAuthenticated, isAdmin, ready, profileLoading, profile } = useAuth();
  const appPath = useAppPath();
  if (!ready || waitingForProfile({ isAuthenticated, profileLoading, profile })) return fallback;
  if (isAuthenticated) {
    const dest = postLoginDestination({ isAdmin, appPath });
    if (dest.type === 'out') return <ExternalRedirect href={dest.href} fallback={fallback} />;
    return <Navigate to={dest.to} replace />;
  }
  return children;
}

export function AdminRoute({ children, fallback = <RouteFallback /> }) {
  const { isAuthenticated, isAdmin, ready, profileLoading, profile } = useAuth();
  const appPath = useAppPath();
  if (!ready || waitingForProfile({ isAuthenticated, profileLoading, profile })) return fallback;
  if (!isAuthenticated) return <Navigate to={appPath('/login')} replace />;
  if (!isAdmin) {
    const href = journalAbsoluteUrl('/v2/dashboard');
    if (href.startsWith('http') && isAdminHost()) {
      return <ExternalRedirect href={href} fallback={fallback} />;
    }
    if (!isAdminHost()) return <Navigate to={appPath('/dashboard')} replace />;
    return <Navigate to={href.startsWith('http') ? appPath('/dashboard') : href} replace />;
  }
  return children;
}

export { goAdminConsole, goJournalDashboard };
