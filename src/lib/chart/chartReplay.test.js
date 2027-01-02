import { describe, expect, it } from 'vitest';
import {
  CHART_REPLAY_SPEEDS,
  LIVE_OFFSET_RIGHT_PX,
  buildReplayFrames,
  clampReplayIndex,
  formatReplayClock,
  indexAtOrBefore,
  mergeReplayBars,
  nextReplayCursor,
  prependReplayHistory,
  replayCenterOffsetPx,
  replaySpeedMs,
  shouldFollowReplayHead,
  sliceReplayBars,
} from './chartReplay.js';

function bar(ts, close = 1) {
  return { timestamp: ts, open: close, high: close, low: close, close, volume: 1 };
}

const BARS = [bar(1000), bar(2000), bar(3000), bar(4000), bar(5000)];

describe('chartReplay', () => {
  it('clamps the replay cursor onto a loaded bar', () => {
    expect(clampReplayIndex(BARS, -4)).toBe(0);
    expect(clampReplayIndex(BARS, 2)).toBe(2);
    expect(clampReplayIndex(BARS, 99)).toBe(4);
    expect(clampReplayIndex([], 3)).toBe(-1);
  });

  it('hides every bar after the replay cursor', () => {
    expect(sliceReplayBars(BARS, 2).map((b) => b.timestamp)).toEqual([1000, 2000, 3000]);
    expect(sliceReplayBars(BARS, 99)).toHaveLength(5);
    expect(sliceReplayBars([], 0)).toEqual([]);
  });

  it('finds the bar at or before a jump time', () => {
    expect(indexAtOrBefore(BARS, 3000)).toBe(2);
    expect(indexAtOrBefore(BARS, 3500)).toBe(2);
    expect(indexAtOrBefore(BARS, 500)).toBe(-1);
    expect(indexAtOrBefore(BARS, 9000)).toBe(4);
  });

  it('steps forward without passing the last loaded bar', () => {
    expect(nextReplayCursor(BARS, 1, 1)).toBe(2);
    expect(nextReplayCursor(BARS, 3, 5)).toBe(4);
    expect(nextReplayCursor(BARS, 4, 1)).toBe(4);
    expect(nextReplayCursor([], 0, 1)).toBe(-1);
  });

  it('prepends older history and keeps the same replay bar under the cursor', () => {
    const older = [bar(100), bar(200), bar(1000)];
    const merged = prependReplayHistory(BARS, older, 2);
    expect(merged.bars.map((b) => b.timestamp)).toEqual([100, 200, 1000, 2000, 3000, 4000, 5000]);
    expect(merged.cursor).toBe(4);
    expect(merged.bars[merged.cursor].timestamp).toBe(3000);
  });

  it('merges overlapping pages without duplicate timestamps', () => {
    expect(mergeReplayBars([bar(1000), bar(2000)], [bar(2000, 9), bar(3000)]).map((b) => [b.timestamp, b.close]))
      .toEqual([[1000, 1], [2000, 9], [3000, 1]]);
  });

  it('maps replay speeds and formats the replay clock', () => {
    expect(CHART_REPLAY_SPEEDS.map((s) => s.id)).toEqual(['0.5', '1', '2', '5', '10']);
    expect(replaySpeedMs('2')).toBe(500);
    expect(replaySpeedMs('nope')).toBe(1000);
    expect(formatReplayClock(Date.UTC(2026, 11, 23, 13, 30))).toMatch(/23/);
  });

  it('builds a candle tick by tick from its open to its exact close', () => {
    const full = { timestamp: 900000, open: 100, high: 110, low: 95, close: 106, volume: 50 };
    const frames = buildReplayFrames(full, { speedId: '1', digits: 2, subBars: [], tfMs: 900000 });
    expect(frames.length).toBeGreaterThan(10);
    expect(frames[0]).toMatchObject({ open: 100, high: 100, low: 100, close: 100 });
    expect(frames.at(-1)).toEqual(full);
    frames.forEach((f, i) => {
      expect(f.timestamp).toBe(full.timestamp);
      expect(f.high).toBeLessThanOrEqual(full.high);
      expect(f.low).toBeGreaterThanOrEqual(full.low);
      if (i) {
        expect(f.high).toBeGreaterThanOrEqual(frames[i - 1].high);
        expect(f.low).toBeLessThanOrEqual(frames[i - 1].low);
      }
    });
  });

  it('places the replay head in the middle of the pane', () => {
    expect(replayCenterOffsetPx(1140)).toBe(570);
    expect(replayCenterOffsetPx(80)).toBe(LIVE_OFFSET_RIGHT_PX);
    expect(replayCenterOffsetPx(0)).toBe(LIVE_OFFSET_RIGHT_PX);
    expect(replayCenterOffsetPx(null)).toBe(LIVE_OFFSET_RIGHT_PX);
  });

  it('follows the replay head only while follow is on and the head is still visible', () => {
    expect(shouldFollowReplayHead({ follow: true, lastIndex: 40, visibleFrom: 10, visibleTo: 40 })).toBe(true);
    expect(shouldFollowReplayHead({ follow: false, lastIndex: 40, visibleFrom: 10, visibleTo: 40 })).toBe(false);
    expect(shouldFollowReplayHead({ follow: true, lastIndex: 40, visibleFrom: 10, visibleTo: 28 })).toBe(false);
    expect(shouldFollowReplayHead({ follow: true, lastIndex: 4, visibleFrom: 10, visibleTo: 40 })).toBe(false);
  });
});
