import { describe, expect, it } from 'vitest';
import {
  TRADING_SESSIONS,
  analyzeSessions,
  displayHourlyProfile,
  formatOffsetLabel,
  formatSessionWindow,
  isSessionActiveNow,
  sessionHourSpans,
} from './sessions.js';

function makeHourlyDays(dayCount = 5) {
  const bars = [];
  for (let d = 0; d < dayCount; d += 1) {
    const baseMs = Date.UTC(2026, 11, 1 + d, 0, 0, 0);
    for (let h = 0; h < 24; h += 1) {
      // Quiet Asia (0..7): range 4; Medium London (7..11): range 10; Peak NY/Overlap (12..15): range 24; Late NY (16..20): range 12.
      let range = 3;
      let low = 2600;
      if (h < 7) {
        range = 4;
        low = 2605;
      } else if (h < 12) {
        range = 10;
        low = 2602;
      } else if (h < 16) {
        range = h === 13 ? 30 : 20;
        low = h === 13 ? 2595 : 2600;
      } else if (h < 21) {
        range = 12;
        low = 2604;
      }
      const high = low + range;
      bars.push({
        timestamp: baseMs + h * 3_600_000,
        open: low + range * 0.3,
        high,
        low,
        close: low + range * 0.7,
      });
    }
  }
  return bars;
}

describe('sessions analytics', () => {
  it('computes session averages, medians, peak hour, and HOD/LOD probabilities', () => {
    const bars = makeHourlyDays(6);
    const res = analyzeSessions(bars, {
      lookbackDays: 60,
      now: new Date('2026-12-22T14:00:00.000Z'), // 14:00 UTC -> London + NY + Overlap active
    });

    expect(res).not.toBeNull();
    expect(res.analyzedDays).toBe(6);
    expect(res.peakHourUtc).toBe(13);
    expect(res.hours[13].isPeak).toBe(true);
    expect(res.hours[13].avgRange).toBeCloseTo(30, 6);
    expect(res.avgHourlyRange).toBeGreaterThan(0);
    expect(res.avgHourlyRange).toBeLessThan(res.hours[13].avgRange);
    expect(res.avgHourlyRangePct).toBeGreaterThan(0);

    const byId = Object.fromEntries(res.sessions.map((s) => [s.id, s]));
    expect(byId.asia.isActiveNow).toBe(false);
    expect(byId.london.isActiveNow).toBe(true);
    expect(byId.newyork.isActiveNow).toBe(true);
    expect(byId.overlap.isActiveNow).toBe(true);

    // Every day's high (2625) and low (2595) happen at 13:00 UTC (inside London, NY, and Overlap).
    expect(byId.newyork.hodPct).toBeCloseTo(100, 4);
    expect(byId.newyork.lodPct).toBeCloseTo(100, 4);
    expect(byId.asia.hodPct).toBe(0);
    expect(byId.asia.avgRange).toBeLessThan(byId.newyork.avgRange);
    expect(res.mostActiveSession.id).toBe('london'); // London includes h=13 (2595..2625, range 30) tied with NY
  });

  it('formats session windows and reorders 24h profile in local timezone (e.g. UTC+7)', () => {
    const asia = TRADING_SESSIONS[0]; // 00:00–08:00 UTC
    const ny = TRADING_SESSIONS[2]; // 12:00–21:00 UTC

    expect(formatSessionWindow(asia, { useLocal: false })).toBe('00:00–08:00 UTC');
    expect(formatSessionWindow(asia, { useLocal: true, offsetMinutes: 420 })).toBe('07:00–15:00');
    expect(formatSessionWindow(ny, { useLocal: true, offsetMinutes: 420 })).toBe('19:00–04:00');
    expect(formatOffsetLabel(420)).toBe('UTC+7');
    expect(formatOffsetLabel(-300)).toBe('UTC−5');
    expect(formatOffsetLabel(330)).toBe('UTC+5:30');

    const res = analyzeSessions(makeHourlyDays(2));
    const localHours = displayHourlyProfile(res.hours, { useLocal: true, offsetMinutes: 420 });
    expect(localHours).toHaveLength(24);
    expect(localHours[0].displayHour).toBe(0);
    // 13:00 UTC peak maps to 20:00 in UTC+7.
    expect(localHours.find((h) => h.isPeak)?.displayHour).toBe(20);
  });

  it('computes 0..24 hour spans including midnight wrap-around in local timezones', () => {
    const asia = TRADING_SESSIONS[0]; // 00..08 UTC
    const london = TRADING_SESSIONS[1]; // 07..16 UTC
    const ny = TRADING_SESSIONS[2]; // 12..21 UTC

    // UTC: single contiguous segments
    expect(sessionHourSpans(asia, { useLocal: false })).toEqual([{ start: 0, span: 8 }]);
    expect(sessionHourSpans(london, { useLocal: false })).toEqual([{ start: 7, span: 9 }]);
    expect(sessionHourSpans(ny, { useLocal: false })).toEqual([{ start: 12, span: 9 }]);

    // UTC+7 (Phnom Penh): NY 19:00–04:00 wraps past midnight into 2 segments
    expect(sessionHourSpans(asia, { useLocal: true, offsetMinutes: 420 })).toEqual([{ start: 7, span: 8 }]);
    expect(sessionHourSpans(london, { useLocal: true, offsetMinutes: 420 })).toEqual([{ start: 14, span: 9 }]);
    expect(sessionHourSpans(ny, { useLocal: true, offsetMinutes: 420 })).toEqual([
      { start: 19, span: 5 },
      { start: 0, span: 4 },
    ]);

    // UTC-5 (New York): Asia 19:00–03:00 wraps past midnight into 2 segments
    expect(sessionHourSpans(asia, { useLocal: true, offsetMinutes: -300 })).toEqual([
      { start: 19, span: 5 },
      { start: 0, span: 3 },
    ]);
  });

  it('detects active sessions accurately and returns null on empty input', () => {
    expect(analyzeSessions([])).toBeNull();
    expect(isSessionActiveNow(TRADING_SESSIONS[0], new Date('2026-12-22T03:00:00.000Z'))).toBe(true);
    expect(isSessionActiveNow(TRADING_SESSIONS[0], new Date('2026-12-22T10:00:00.000Z'))).toBe(false);
  });
});
