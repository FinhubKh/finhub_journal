import { Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import V2ErrorBoundary from './ErrorBoundary';
import Spinner from './ui/Spinner';
import { toClassicTarget } from './shell/nav';

/** Wraps a native v2 page: per-route error boundary, Suspense spinner, scroll container. */
export default function V2Page({ fill = false, children }) {
  const { pathname } = useLocation();
  return (
    <V2ErrorBoundary key={pathname} classicTarget={toClassicTarget(pathname)}>
      <Suspense fallback={<Spinner />}>
        <div className={`v2-page${fill ? ' v2-page--fill' : ''}`}>{children}</div>
      </Suspense>
    </V2ErrorBoundary>
  );
}
