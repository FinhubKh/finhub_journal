import { Suspense } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LuTrophy } from 'react-icons/lu';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { V2_BASE } from '../../lib/basePath';
import V2ErrorBoundary from '../ErrorBoundary';
import useDocumentScroll from '../lib/useDocumentScroll';
import { IconButton } from '../ui/IconButton';
import Spinner from '../ui/Spinner';
import ThemeToggle from '../ui/ThemeToggle';
import { V2_DASHBOARD } from './nav';

/**
 * Frame for public v2 pages (leaderboard, shared account, shared backtest): a glass top bar
 * and a centred content column. The document scrolls (no app panel).
 */
export default function PublicShell({ children }) {
  const { pathname } = useLocation();
  useDocumentScroll();
  const onLeaderboard = pathname.replace(/\/+$/, '') === `${V2_BASE}/leaderboard`;
  const onPricing = pathname.replace(/\/+$/, '') === `${V2_BASE}/pricing`;
  const { isAuthenticated } = useAuth();

  return (
    <div className="v2-public">
      <header className="v2-public__top v2-glass">
        <BrandLogo size="sm" />
        <nav className="v2-public__actions" aria-label="Account">
          {!onLeaderboard ? (
            <>
              <Link className="v2-btn v2-btn--ghost v2-public__secondary" to={`${V2_BASE}/leaderboard`}>Leaderboard</Link>
              {/* Phones: icon-only, so the link stays reachable when the text buttons are hidden. */}
              <Link className="v2-iconbtn v2-public__compact" to={`${V2_BASE}/leaderboard`} aria-label="Leaderboard" title="Leaderboard">
                <LuTrophy aria-hidden="true" />
              </Link>
            </>
          ) : null}
          {!onPricing ? (
            <Link className="v2-btn v2-btn--ghost v2-public__secondary" to={`${V2_BASE}/pricing`}>Pricing</Link>
          ) : null}
          <ThemeToggle />
          {isAuthenticated ? (
            <Link className="v2-btn v2-btn--primary" to={`${V2_DASHBOARD}/overview`}>Open dashboard</Link>
          ) : (
            <>
              <Link className="v2-btn v2-btn--ghost v2-public__secondary" to={`${V2_BASE}/login`}>Sign in</Link>
              <Link className="v2-btn v2-btn--primary" to={`${V2_BASE}/login?mode=signup`}>Get started</Link>
            </>
          )}
        </nav>
      </header>
      <main className="v2-public__main">
        <V2ErrorBoundary key={pathname}>
          <Suspense fallback={<Spinner />}>{children}</Suspense>
        </V2ErrorBoundary>
      </main>
    </div>
  );
}
