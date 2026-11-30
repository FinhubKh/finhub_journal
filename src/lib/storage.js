/**
 * Best-effort browser storage helpers. Some privacy modes expose storage but
 * throw when it is read or written, so callers should be able to continue with
 * in-memory defaults instead of crashing the app.
 */
function getStorage(kind) {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function storageGet(kind, key) {
  try {
    return getStorage(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function storageSet(kind, key, value) {
  try {
    getStorage(kind)?.setItem(key, value);
  } catch {
    // Storage is optional; the current tab can keep working without it.
  }
}

export function storageRemove(kind, key) {
  try {
    getStorage(kind)?.removeItem(key);
  } catch {
    // Storage is optional; the current tab can keep working without it.
  }
}
