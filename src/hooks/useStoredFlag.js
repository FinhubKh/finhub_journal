import { useEffect, useState } from 'react';

/** A boolean remembered in localStorage as '1' / '0' (storage errors are ignored). */
export function useStoredFlag(key, defaultValue) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      /* ignore */
    }
    return defaultValue;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [key, value]);

  return [value, setValue];
}
