import { Suspense, useEffect } from 'react';
import './theme/tokens.css';
import './theme/glass.css';
import './theme/fallback.css';
import Backdrop from './shell/Backdrop';
import Spinner from './ui/Spinner';

/** Root of every /v2 page: tokens scope, animated backdrop, and the html.v2-active flag for toasts. */
export default function V2Root({ children }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('v2-active');
    return () => root.classList.remove('v2-active');
  }, []);

  return (
    <div className="v2">
      <Backdrop />
      <Suspense fallback={<Spinner />}>{children}</Suspense>
    </div>
  );
}
