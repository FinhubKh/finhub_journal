import { useEffect, useState } from 'react';
import CommandPalette from './CommandPalette';
import Dock from './Dock';
import GlobalSideChat from './GlobalSideChat';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import useMediaQuery from './useMediaQuery';
import { readNavPref, writeNavPref } from './nav';

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export default function V2Shell({ children }) {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [pref, setPref] = useState(() => readNavPref(safeStorage()));
  const [cmdOpen, setCmdOpen] = useState(false);
  const mode = isDesktop && pref === 'side' ? 'side' : 'dock';

  function choose(next) {
    setPref(next);
    writeNavPref(safeStorage(), next);
  }

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="v2-app" data-nav={mode}>
      {mode === 'side' ? <Sidebar onFold={() => choose('dock')} /> : null}
      <div className="v2-main">
        <Topbar onOpenCommand={() => setCmdOpen(true)} />
        <main className="v2-content">{children}</main>
      </div>
      <GlobalSideChat isDesktop={isDesktop} />
      {mode === 'dock' ? <Dock onUnfold={isDesktop ? () => choose('side') : undefined} /> : null}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        navMode={mode}
        onToggleNav={isDesktop ? () => choose(mode === 'side' ? 'dock' : 'side') : undefined}
      />
    </div>
  );
}
