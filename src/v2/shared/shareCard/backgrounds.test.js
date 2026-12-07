import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BACKGROUND,
  MAX_PHOTO_BYTES,
  PRESETS,
  loadBackground,
  photoToDataUrl,
  saveBackground,
} from './backgrounds.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

describe('backgrounds', () => {
  it('has 6 presets with brand violet first', () => {
    expect(PRESETS).toHaveLength(6);
    expect(PRESETS[0].id).toBe('violet');
    expect(PRESETS.every((p) => p.stops.length === 3)).toBe(true);
    expect(DEFAULT_BACKGROUND).toEqual({ type: 'preset', preset: 'violet' });
  });

  it('round-trips a preset and a photo', () => {
    const s = memoryStorage();
    expect(saveBackground({ type: 'preset', preset: 'ocean' }, s)).toBe(true);
    expect(loadBackground(s)).toEqual({ type: 'preset', preset: 'ocean' });
    expect(saveBackground({ type: 'photo', dataUrl: 'data:image/jpeg;base64,AAAA' }, s)).toBe(true);
    expect(loadBackground(s)).toEqual({ type: 'photo', dataUrl: 'data:image/jpeg;base64,AAAA' });
  });

  it('falls back to the default on missing, broken or unknown values', () => {
    expect(loadBackground(memoryStorage())).toEqual(DEFAULT_BACKGROUND);
    expect(loadBackground(memoryStorage({ 'finhubkh.shareCard.background': '{oops' }))).toEqual(DEFAULT_BACKGROUND);
    expect(loadBackground(memoryStorage({ 'finhubkh.shareCard.background': '{"type":"preset","preset":"nope"}' }))).toEqual(DEFAULT_BACKGROUND);
    expect(loadBackground(undefined)).toEqual(DEFAULT_BACKGROUND);
  });

  it('reports false when storage is full', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(saveBackground({ type: 'preset', preset: 'violet' }, full)).toBe(false);
  });

  it('drops the old saved choice when the new one does not fit, so it is not restored next visit', () => {
    const data = { 'finhubkh.shareCard.background': JSON.stringify({ type: 'photo', dataUrl: 'data:image/jpeg;base64,OLD' }) };
    const full = {
      getItem: (k) => (k in data ? data[k] : null),
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: (k) => { delete data[k]; },
    };
    expect(saveBackground({ type: 'photo', dataUrl: 'data:image/jpeg;base64,NEW' }, full)).toBe(false);
    expect(loadBackground(full)).toEqual(DEFAULT_BACKGROUND);
  });

  it('still reports false when the storage cannot remove the old value either', () => {
    const blocked = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => { throw new Error('SecurityError'); },
    };
    expect(saveBackground({ type: 'photo', dataUrl: 'data:image/jpeg;base64,NEW' }, blocked)).toBe(false);
  });

  it('refuses a photo over 25 MB before trying to decode it', async () => {
    expect(MAX_PHOTO_BYTES).toBe(25 * 1024 * 1024);
    const decode = vi.fn();
    vi.stubGlobal('createImageBitmap', decode);
    try {
      await expect(photoToDataUrl({ size: MAX_PHOTO_BYTES + 1 })).rejects.toThrow(/too large/i);
      expect(decode).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
