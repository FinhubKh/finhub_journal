import { Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import V2ErrorBoundary from './ErrorBoundary';
import Spinner from './ui/Spinner';
import { toClassicTarget } from './shell/nav';

/**
 * TEMPORARY (phases 1–5): mounts a classic page inside v2 until its native version ships.
 * variant 'app'    → glass panel inside the dashboard shell; `fill` = page manages its own scroll.
 * variant 'public' → full page over the backdrop (landing, auth, share, admin).
 * The frame never scrolls (its glass layer must stay put); the inner body scrolls instead.
 * Delete in phase 6 together with theme/fallback.css.
 */
export default function ClassicInGlass({ variant = 'app', fill = false, children }) {
  const { pathname } = useLocation();
  const isApp = variant === 'app';
  const frame = isApp ? 'v2-classic v2-classic--app' : 'v2-classic v2-classic--public';
  const body = `v2-classic__body${isApp && !fill ? ' is-scroll' : ''}`;

  return (
    <V2ErrorBoundary key={pathname} classicTarget={toClassicTarget(pathname)}>
      <Suspense fallback={<Spinner />}>
        <div className={`v2-reskin ${frame}`}>
          <div className={body}>{children}</div>
        </div>
      </Suspense>
    </V2ErrorBoundary>
  );
}
