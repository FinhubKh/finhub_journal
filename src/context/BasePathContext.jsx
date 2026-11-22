import { createContext, useCallback, useContext } from 'react';
import { joinBase } from '../lib/basePath';

const BasePathContext = createContext('');

/** Everything rendered inside builds internal links relative to `base`. */
export function BasePathProvider({ base, children }) {
  return <BasePathContext.Provider value={base}>{children}</BasePathContext.Provider>;
}

export function useBasePath() {
  return useContext(BasePathContext);
}

/** Returns `appPath(path)`: use it for every internal navigate()/Link target in shared code. */
export function useAppPath() {
  const base = useBasePath();
  return useCallback((path) => joinBase(base, path), [base]);
}
