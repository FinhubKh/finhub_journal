import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppPath } from '../context/BasePathContext';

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

export function ProtectedRoute({ children }) {
  const { isAuthenticated, isAdmin, ready, profileLoading } = useAuth();
  const appPath = useAppPath();
  if (!ready || (isAuthenticated && profileLoading)) return <RouteFallback />;
  if (!isAuthenticated) return <Navigate to={appPath('/login')} replace />;
  if (isAdmin) return <Navigate to={appPath('/admin')} replace />;
  return children;
}

export function GuestRoute({ children }) {
  const { isAuthenticated, isAdmin, ready, profileLoading } = useAuth();
  const appPath = useAppPath();
  if (!ready || (isAuthenticated && profileLoading)) return <RouteFallback />;
  if (isAuthenticated) return <Navigate to={appPath(isAdmin ? '/admin' : '/dashboard')} replace />;
  return children;
}

export function AdminRoute({ children }) {
  const { isAuthenticated, isAdmin, ready, profileLoading } = useAuth();
  const appPath = useAppPath();
  if (!ready || profileLoading) return <RouteFallback />;
  if (!isAuthenticated) return <Navigate to={appPath('/login')} replace />;
  if (!isAdmin) return <Navigate to={appPath('/dashboard')} replace />;
  return children;
}
