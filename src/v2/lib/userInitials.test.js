import { describe, expect, it } from 'vitest';
import { userInitials } from './userInitials.js';

describe('userInitials', () => {
  it('uses first letters of the first two words of a name', () => {
    expect(userInitials('Ada Lovelace')).toBe('AL');
    expect(userInitials('  grace  brewster hopper ')).toBe('GB');
  });

  it('uses the local part of an email', () => {
    expect(userInitials('john.doe@example.com')).toBe('JD');
    expect(userInitials('trader@example.com')).toBe('TR');
  });

  it('handles single short names', () => {
    expect(userInitials('a')).toBe('A');
  });

  it('returns ? when empty', () => {
    expect(userInitials('')).toBe('?');
    expect(userInitials(null)).toBe('?');
    expect(userInitials(undefined)).toBe('?');
  });
});
