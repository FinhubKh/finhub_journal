import { describe, expect, it } from 'vitest';
import { addDaysIso, localToday } from './dates.js';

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
