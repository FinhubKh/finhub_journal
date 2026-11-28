export const SOLID_PREF_KEY = 'finhub:v2:solid';

/** "Solid panels" (no glass blur). Off unless the user turned it on. Storage errors read as off. */
export function readSolidPref(storage) {
  try {
    return storage?.getItem(SOLID_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSolidPref(storage, on) {
  try {
    storage?.setItem(SOLID_PREF_KEY, on ? '1' : '0');
  } catch {
    /* storage unavailable: the preference just won't persist */
  }
}
