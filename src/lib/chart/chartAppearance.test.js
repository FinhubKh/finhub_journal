import { describe, expect, it } from 'vitest';
import {
  CHART_BG_PRESETS,
  appearanceStorageKey,
  normalizeAppearance,
  readChartAppearance,
  writeChartAppearance,
} from './chartAppearance.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

describe('normalizeAppearance', () => {
  it('defaults to theme background, theme candles and grid on', () => {
    expect(normalizeAppearance(null)).toEqual({
      background: null,
      showGrid: true,
      candleUp: null,
      candleDown: null,
    });
  });

  it('keeps a hex background, candle colours and grid off', () => {
    expect(normalizeAppearance({
      background: '#131722',
      showGrid: false,
      candleUp: '#22C55E',
      candleDown: '#EF4444',
    })).toEqual({
      background: '#131722',
      showGrid: false,
      candleUp: '#22c55e',
      candleDown: '#ef4444',
    });
  });

  it('drops an invalid background colour', () => {
    expect(normalizeAppearance({ background: 'navy', showGrid: true }).background).toBeNull();
  });
});

describe('chart appearance storage', () => {
  it('round-trips a saved background for the user', () => {
    const storage = memoryStorage();
    writeChartAppearance(storage, 'u1', { background: '#000000', showGrid: false });
    expect(readChartAppearance(storage, 'u1')).toEqual({
      background: '#000000',
      showGrid: false,
      candleUp: null,
      candleDown: null,
    });
    expect(storage.data[appearanceStorageKey('u1')]).toBeTruthy();
  });

  it('returns defaults when nothing is stored', () => {
    expect(readChartAppearance(memoryStorage(), 'u1')).toEqual({
      background: null,
      showGrid: true,
      candleUp: null,
      candleDown: null,
    });
  });
});

describe('CHART_BG_PRESETS', () => {
  it('includes theme, black, navy and white', () => {
    expect(CHART_BG_PRESETS.map((p) => p.id)).toEqual(['theme', 'black', 'navy', 'white']);
  });
});
