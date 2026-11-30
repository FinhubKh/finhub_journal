import { describe, expect, it } from 'vitest';
import { storageGet, storageRemove, storageSet } from './storage';

describe('storage helpers', () => {
  it('reads, writes, and removes browser storage values', () => {
    const store = new Map();
    const originalWindow = globalThis.window;
    globalThis.window = {
      localStorage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
      },
    };

    storageSet('local', 'key', 'value');
    expect(storageGet('local', 'key')).toBe('value');
    storageRemove('local', 'key');
    expect(storageGet('local', 'key')).toBeNull();

    globalThis.window = originalWindow;
  });

  it('falls back safely when storage throws', () => {
    const originalWindow = globalThis.window;
    globalThis.window = {};
    Object.defineProperty(globalThis.window, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked'); },
    });

    expect(storageGet('local', 'key')).toBeNull();
    expect(() => storageSet('local', 'key', 'value')).not.toThrow();
    expect(() => storageRemove('local', 'key')).not.toThrow();

    globalThis.window = originalWindow;
  });
});
