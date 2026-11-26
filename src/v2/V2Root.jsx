import { Suspense, useEffect, useState } from 'react';
import './theme/tokens.css';
import './theme/glass.css';
import './theme/widgets.css';
import './theme/fallback.css';
import Backdrop from './shell/Backdrop';
import { V2PrefsProvider, useV2Prefs } from './V2Prefs';
import { V2DialogProvider } from './shared/V2Dialogs';
import { V2PortalContext } from './ui/portal';
import Spinner from './ui/Spinner';

function V2Frame({ children }) {
  const [rootEl, setRootEl] = useState(null);
  const { solid } = useV2Prefs();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('v2-active');
    return () => root.classList.remove('v2-active');
  }, []);

  // Toasts render outside .v2, so the solid flag is mirrored on <html>.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('v2-solid', solid);
    return () => root.classList.remove('v2-solid');
  }, [solid]);

  return (
    <div className="v2" ref={setRootEl} data-solid={solid || undefined}>
      <Backdrop />
      <V2PortalContext.Provider value={rootEl}>
        <V2DialogProvider>
          <Suspense fallback={<Spinner />}>{children}</Suspense>
        </V2DialogProvider>
      </V2PortalContext.Provider>
    </div>
  );
}

/** Root of every /v2 page: tokens scope, animated backdrop, modal portal target, html.v2-active flag. */
export default function V2Root({ children }) {
  return (
    <V2PrefsProvider>
      <V2Frame>{children}</V2Frame>
    </V2PrefsProvider>
  );
}
