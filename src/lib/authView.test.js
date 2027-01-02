import { describe, expect, it } from 'vitest';
import { AUTH_PERKS, MIN_PASSWORD_LENGTH, SIGNUP_CONFIRM_MESSAGE, validateNewPassword, signedInAfterSignUp, validateReset, validateSignIn, validateSignUp } from './authView.js';

describe('AUTH_PERKS', () => {
  it('lists the three welcome-panel perks', () => {
    expect(AUTH_PERKS).toEqual([
      'Log trades with R-multiples and notes',
      'Review equity curve and win rate stats',
      'Sync closed trades from MetaTrader automatically',
    ]);
  });
});

describe('validateSignIn', () => {
  it('needs both fields, then a configured backend', () => {
    expect(validateSignIn({ email: '', password: 'x', configured: true })).toBe('Please fill in all fields.');
    expect(validateSignIn({ email: 'a@b.c', password: '', configured: true })).toBe('Please fill in all fields.');
    expect(validateSignIn({ email: 'a@b.c', password: 'x', configured: false })).toBe('Add your Supabase keys first.');
    expect(validateSignIn({ email: 'a@b.c', password: 'x', configured: true })).toBeNull();
  });
});

describe('validateSignUp', () => {
  const ok = { name: 'Dara', email: 'a@b.c', password: 'secret12', confirm: 'secret12', configured: true };

  it('checks in classic order', () => {
    expect(validateSignUp({ ...ok, name: '  ' })).toBe('Please fill in all fields.');
    expect(validateSignUp({ ...ok, confirm: '' })).toBe('Please fill in all fields.');
    expect(validateSignUp({ ...ok, name: 'x'.repeat(41) })).toBe('Keep your name under 40 characters.');
    expect(validateSignUp({ ...ok, confirm: 'other' })).toBe('Passwords do not match.');
    expect(validateSignUp({ ...ok, password: '1234567', confirm: '1234567' })).toBe('Password must be at least 8 characters.');
    expect(validateSignUp({ ...ok, configured: false })).toBe('Add your Supabase keys first.');
    expect(validateSignUp(ok)).toBeNull();
  });

  it('allows exactly 40 characters', () => {
    expect(validateSignUp({ ...ok, name: 'x'.repeat(40) })).toBeNull();
  });
});

describe('validateReset', () => {
  it('needs an email', () => {
    expect(validateReset({ email: '' })).toBe('Please enter your email.');
    expect(validateReset({ email: 'a@b.c' })).toBeNull();
  });
});

describe('signedInAfterSignUp', () => {
  it('is true when sign-up returned a session', () => {
    expect(signedInAfterSignUp({ access_token: 't' })).toBe(true);
    expect(signedInAfterSignUp({ session: { access_token: 't' } })).toBe(true);
    expect(signedInAfterSignUp({ user: {} })).toBe(false);
    expect(signedInAfterSignUp(null)).toBe(false);
  });
});

describe('validateNewPassword', () => {
  it('requires both fields, a match and the sign-up minimum length', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(validateNewPassword({ password: '', confirm: '' })).toBe('Please fill in all fields.');
    expect(validateNewPassword({ password: 'abcdefgh', confirm: 'abcdefgx' })).toBe('Passwords do not match.');
    expect(validateNewPassword({ password: 'abc', confirm: 'abc' })).toBe('Password must be at least 8 characters.');
    expect(validateNewPassword({ password: 'abcdefgh', confirm: 'abcdefgh' })).toBeNull();
  });

  it('tells new users to confirm their email', () => {
    expect(SIGNUP_CONFIRM_MESSAGE).toMatch(/check your email/i);
    expect(SIGNUP_CONFIRM_MESSAGE).toMatch(/confirm/i);
  });
});
