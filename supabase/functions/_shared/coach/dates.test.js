import { describe, expect, it } from 'vitest';
import { addDaysIso, focusCutoff, localToday } from './dates.js';

describe('addDaysIso', () => {
  it('adds and subtracts days across month and year ends', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysIso('2026-12-11', -30)).toBe('2026-11-11');
  });
});

describe('localToday', () => {
  it('returns the calendar date in the given timezone', () => {
    const now = new Date('2026-12-10T22:30:00Z');
    expect(localToday('Asia/Phnom_Penh', now)).toBe('2026-12-11');
    expect(localToday('America/New_York', now)).toBe('2026-12-10');
    expect(localToday('UTC', now)).toBe('2026-12-10');
  });

  it('falls back to Asia/Phnom_Penh for an unknown zone', () => {
    expect(localToday('Mars/Base', new Date('2026-12-10T22:30:00Z'))).toBe('2026-12-11');
  });

  it('falls back to Asia/Phnom_Penh when no zone is given', () => {
    const now = new Date('2026-12-10T22:30:00Z');
    expect(localToday(undefined, now)).toBe('2026-12-11');
    expect(localToday('', now)).toBe('2026-12-11');
    expect(localToday(null, now)).toBe('2026-12-11');
  });
});

describe('focusCutoff', () => {
  it('is 7 days before a daily debrief starts, 14 before a weekly one', () => {
    expect(focusCutoff('daily', '2026-12-10')).toBe('2026-12-03');
    expect(focusCutoff('weekly', '2026-12-07')).toBe('2026-11-23');
  });

  it('crosses month and year ends', () => {
    expect(focusCutoff('daily', '2027-01-03')).toBe('2026-12-27');
    expect(focusCutoff('weekly', '2027-01-04')).toBe('2026-12-21');
    expect(focusCutoff('daily', '2026-03-05')).toBe('2026-02-26');
  });

  it('is the earliest period_end a previous debrief may have: one ending on the cutoff counts, a day before does not', () => {
    const cutoff = focusCutoff('daily', '2026-12-10');
    expect(cutoff <= '2026-12-03').toBe(true);
    expect(cutoff <= '2026-12-02').toBe(false);
  });

  it('treats an unknown kind as daily', () => {
    expect(focusCutoff(undefined, '2026-12-10')).toBe('2026-12-03');
  });
});
