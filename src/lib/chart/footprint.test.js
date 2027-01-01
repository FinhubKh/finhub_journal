import { describe, expect, it } from 'vitest';
import {
  aggregateFootprint,
  applyLiveTick,
  classifyTick,
  footprintBinSize,
} from './footprint.js';

describe('footprintBinSize', () => {
  it('uses a readable gold bin and tighter bins for FX', () => {
    expect(footprintBinSize('XAUUSD')).toBe(0.1);
    expect(footprintBinSize('EURUSD')).toBe(0.0001);
    expect(footprintBinSize('USDJPY')).toBe(0.01);
  });
});

describe('classifyTick', () => {
  it('uses exchange buy/sell flags when present', () => {
    expect(classifyTick(null, { bid: 2650.1, flags: 32 })).toBe('buy');
    expect(classifyTick(null, { bid: 2650.1, flags: 64 })).toBe('sell');
  });

  it('falls back to the bid tick rule for gold quote ticks', () => {
    const prev = { bid: 2650.1 };
    expect(classifyTick(prev, { bid: 2650.2 })).toBe('buy');
    expect(classifyTick(prev, { bid: 2650.0 })).toBe('sell');
    expect(classifyTick(prev, { bid: 2650.1 }, 'buy')).toBe('buy');
  });
});

describe('aggregateFootprint', () => {
  it('groups gold ticks into timeframe bars and price bins', () => {
    const ticks = [
      { ts: 1_700_000_000_000, bid: 2650.02 },
      { ts: 1_700_000_001_000, bid: 2650.08 },
      { ts: 1_700_000_002_000, bid: 2650.04 },
      { ts: 1_700_000_900_000, bid: 2650.21 },
    ];
    const bars = aggregateFootprint(ticks, { tfMs: 900_000, binSize: 0.1 });
    expect(bars).toHaveLength(2);
    expect(bars[0].timestamp).toBe(1_699_999_200_000);
    expect(bars[0].levels).toEqual([
      { price: 2650.0, buy: 1, sell: 1, delta: 0 },
    ]);
    expect(bars[0].buy).toBe(1);
    expect(bars[0].sell).toBe(1);
    expect(bars[1].timestamp).toBe(1_700_000_100_000);
    expect(bars[1].levels[0]).toMatchObject({ price: 2650.2, buy: 1, sell: 0 });
  });
});

describe('applyLiveTick', () => {
  it('adds a live gold tick onto the current footprint bar', () => {
    const bars = aggregateFootprint(
      [
        { ts: 1_700_000_000_000, bid: 2650.02 },
        { ts: 1_700_000_001_000, bid: 2650.12 },
      ],
      { tfMs: 900_000, binSize: 0.1 },
    );
    const next = applyLiveTick(bars, { ts: 1_700_000_002_000, bid: 2650.18 }, { tfMs: 900_000, binSize: 0.1 });
    const bar = next[next.length - 1];
    expect(bar.buy).toBe(2);
    expect(bar.levels.find((l) => l.price === 2650.1)?.buy).toBe(2);
  });
});
