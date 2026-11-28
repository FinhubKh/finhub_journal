import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { readSolidPref, writeSolidPref } from './lib/prefs';

const V2PrefsContext = createContext({ solid: false, setSolid: () => {} });

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** v2-only display preferences. Lives in V2Root so every /v2 page (and Settings) shares it. */
export function V2PrefsProvider({ children }) {
  const [solid, setSolidState] = useState(() => readSolidPref(safeStorage()));
  const setSolid = useCallback((on) => {
    setSolidState(on);
    writeSolidPref(safeStorage(), on);
  }, []);
  const value = useMemo(() => ({ solid, setSolid }), [solid, setSolid]);
  return <V2PrefsContext.Provider value={value}>{children}</V2PrefsContext.Provider>;
}

export function useV2Prefs() {
  return useContext(V2PrefsContext);
}
