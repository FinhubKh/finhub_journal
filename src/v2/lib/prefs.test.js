import { describe, expect, it } from 'vitest';
import { SOLID_PREF_KEY, readSolidPref, writeSolidPref } from './prefs.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

const throwing = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
};

describe('solid panels preference', () => {
  it('defaults to off', () => {
    expect(readSolidPref(memoryStorage())).toBe(false);
    expect(readSolidPref(undefined)).toBe(false);
    expect(readSolidPref(throwing)).toBe(false);
  });

  it('reads and writes "1" / "0"', () => {
    const s = memoryStorage();
    writeSolidPref(s, true);
    expect(s.data[SOLID_PREF_KEY]).toBe('1');
    expect(readSolidPref(s)).toBe(true);
    writeSolidPref(s, false);
    expect(readSolidPref(s)).toBe(false);
    expect(SOLID_PREF_KEY).toBe('finhub:v2:solid');
  });

  it('ignores storage errors on write', () => {
    expect(() => writeSolidPref(throwing, true)).not.toThrow();
  });
});
