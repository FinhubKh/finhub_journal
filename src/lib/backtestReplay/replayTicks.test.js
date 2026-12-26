import { describe, expect, it } from 'vitest';
import {
  generateCandleTicks,
  liveTickTimingForSpeed,
  subTimeframeCandidates,
} from './replayTicks.js';

describe('replayTicks', () => {
  it('generates smooth organic ticks bounded within [low, high] and ending at exact OHLCV', () => {
    const bar = {
      timestamp: Date.UTC(2026, 5, 1, 10, 0),
      open: 2650,
      high: 2662,
      low: 2644,
      close: 2658,
      volume: 1200,
    };

    const frames = generateCandleTicks(bar, { ticksPerBar: 20, digits: 2 });
    expect(frames.length).toBeGreaterThanOrEqual(16);
    expect(frames[0].tickPrice).toBe(2650);
    expect(frames[0].isFinalTick).toBe(false);

    let prevHigh = frames[0].bar.high;
    let prevLow = frames[0].bar.low;
    for (const f of frames) {
      expect(f.tickPrice).toBeGreaterThanOrEqual(bar.low);
      expect(f.tickPrice).toBeLessThanOrEqual(bar.high);
      expect(f.bar.high).toBeGreaterThanOrEqual(prevHigh);
      expect(f.bar.low).toBeLessThanOrEqual(prevLow);
      prevHigh = f.bar.high;
      prevLow = f.bar.low;
    }

    const last = frames[frames.length - 1];
    expect(last.isFinalTick).toBe(true);
    expect(last.progress).toBe(1);
    expect(last.bar).toEqual(bar);
  });

  it('follows real lower-timeframe sub-candles in chronological order when provided', () => {
    const t0 = Date.UTC(2026, 5, 1, 10, 0);
    const bar = {
      timestamp: t0,
      open: 2650,
      high: 2670,
      low: 2635,
      close: 2645,
      volume: 500,
    };
    // Sub-candle 1 rallies to 2670 FIRST, sub-candle 2 drops to 2635 SECOND!
    const subBars = [
      { timestamp: t0, open: 2650, high: 2670, low: 2648, close: 2668, volume: 250 },
      { timestamp: t0 + 300_000, open: 2668, high: 2669, low: 2635, close: 2645, volume: 250 },
    ];

    const frames = generateCandleTicks(bar, { ticksPerBar: 16, digits: 2, subBars, tfMs: 900_000 });
    const highIdx = frames.findIndex((f) => f.bar.high >= 2670);
    const lowIdx = frames.findIndex((f) => f.bar.low <= 2635);
    expect(highIdx).toBeGreaterThan(-1);
    expect(lowIdx).toBeGreaterThan(highIdx); // High occurred chronologically BEFORE low!
    expect(frames.at(-1).bar).toEqual(bar);
  });

  it('returns single exact frame when ticksPerBar is 1 (20x fast mode)', () => {
    const bar = { timestamp: 1000, open: 10, high: 12, low: 9, close: 11, volume: 50 };
    const frames = generateCandleTicks(bar, { ticksPerBar: 1, digits: 2 });
    expect(frames).toHaveLength(1);
    expect(frames[0].isFinalTick).toBe(true);
    expect(frames[0].bar).toEqual(bar);
  });

  it('returns speed timings and sub-timeframe candidates', () => {
    expect(liveTickTimingForSpeed('1').ticksPerBar).toBeGreaterThan(15);
    expect(liveTickTimingForSpeed('20').ticksPerBar).toBe(1);
    expect(subTimeframeCandidates('15m')).toEqual(['1m', '5m']);
    expect(subTimeframeCandidates('1h')).toEqual(['5m', '15m']);
    expect(subTimeframeCandidates('1m')).toEqual([]);
  });
});
