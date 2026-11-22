import { Suspense, useEffect, useState } from 'react';
import './theme/tokens.css';
import './theme/glass.css';
import './theme/widgets.css';
import './theme/fallback.css';
import Backdrop from './shell/Backdrop';
import { V2PortalContext } from './ui/portal';
import Spinner from './ui/Spinner';

/** Root of every /v2 page: tokens scope, animated backdrop, modal portal target, html.v2-active flag. */
export default function V2Root({ children }) {
  const [rootEl, setRootEl] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('v2-active');
    return () => root.classList.remove('v2-active');
  }, []);

  return (
    <div className="v2" ref={setRootEl}>
      <Backdrop />
      <V2PortalContext.Provider value={rootEl}>
        <Suspense fallback={<Spinner />}>{children}</Suspense>
      </V2PortalContext.Provider>
    </div>
  );
}
