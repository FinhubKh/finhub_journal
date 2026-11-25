import { Suspense } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LuMoon, LuSun } from 'react-icons/lu';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { V2_BASE } from '../../lib/basePath';
import V2ErrorBoundary from '../ErrorBoundary';
import { IconButton } from '../ui/IconButton';
import Spinner from '../ui/Spinner';
import { V2_DASHBOARD, toClassicTarget } from './nav';

/**
 * Frame for public v2 pages (leaderboard, shared account, shared backtest): a glass top bar
 * and a centred content column. The document scrolls (no app panel).
 */
export default function PublicShell({ children }) {
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="v2-public">
      <header className="v2-public__top v2-glass">
        <BrandLogo size="sm" />
        <nav className="v2-public__actions" aria-label="Account">
          {pathname !== `${V2_BASE}/leaderboard` ? (
            <Link className="v2-btn v2-btn--ghost v2-public__secondary" to={`${V2_BASE}/leaderboard`}>Leaderboard</Link>
          ) : null}
          <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
            {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          </IconButton>
          {isAuthenticated ? (
            <Link className="v2-btn v2-btn--primary" to={`${V2_DASHBOARD}/overview`}>Open dashboard</Link>
          ) : (
            <>
              <Link className="v2-btn v2-btn--ghost v2-public__secondary" to={`${V2_BASE}/login`}>Sign in</Link>
              <Link className="v2-btn v2-btn--primary" to={`${V2_BASE}/login`}>Open your journal</Link>
            </>
          )}
        </nav>
      </header>
      <main className="v2-public__main">
        <V2ErrorBoundary key={pathname} classicTarget={toClassicTarget(pathname)}>
          <Suspense fallback={<Spinner />}>{children}</Suspense>
        </V2ErrorBoundary>
      </main>
    </div>
  );
}
