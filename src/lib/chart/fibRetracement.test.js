import { describe, expect, it } from 'vitest';
import {
  FIB_RETRACEMENT_LEVELS,
  fibLevelPrice,
  fibRetracementLevels,
  fibSpanX,
} from './fibRetracement.js';

describe('FIB_RETRACEMENT_LEVELS', () => {
  it('uses the TradingView retracement set plus 1.272 and 1.618', () => {
    expect(FIB_RETRACEMENT_LEVELS).toEqual([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618]);
  });
});

describe('fibLevelPrice', () => {
  it('puts 0 on the second point and 1 on the first point', () => {
    expect(fibLevelPrice(200, 100, 0)).toBe(100);
    expect(fibLevelPrice(200, 100, 1)).toBe(200);
  });

  it('places 0.618 between the swing points', () => {
    expect(fibLevelPrice(200, 100, 0.618)).toBeCloseTo(161.8);
  });

  it('extends past the first point for 1.618', () => {
    expect(fibLevelPrice(200, 100, 1.618)).toBeCloseTo(261.8);
  });
});

describe('fibRetracementLevels', () => {
  it('returns a price for every retracement level', () => {
    const rows = fibRetracementLevels(200, 100);
    expect(rows).toHaveLength(FIB_RETRACEMENT_LEVELS.length);
    expect(rows.find((r) => r.level === 0.5)).toMatchObject({ level: 0.5, price: 150 });
  });
});

describe('fibSpanX', () => {
  it('covers only the space between the two handles', () => {
    expect(fibSpanX(40, 180)).toEqual({ left: 40, right: 180 });
    expect(fibSpanX(180, 40)).toEqual({ left: 40, right: 180 });
  });
});
