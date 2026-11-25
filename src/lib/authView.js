export const AUTH_PERKS = Object.freeze([
  'Log trades with R-multiples and notes',
  'Review equity curve and win rate stats',
  'Sync closed trades from MetaTrader automatically',
]);

/** First problem with the sign-in form (classic wording), or null. */
export function validateSignIn({ email, password, configured }) {
  if (!email || !password) return 'Please fill in all fields.';
  if (!configured) return 'Add your Supabase keys first.';
  return null;
}

/** First problem with the sign-up form (classic wording and order), or null. */
export function validateSignUp({ name, email, password, confirm, configured }) {
  if (!String(name || '').trim() || !email || !password || !confirm) return 'Please fill in all fields.';
  if (String(name).trim().length > 40) return 'Keep your name under 40 characters.';
  if (password !== confirm) return 'Passwords do not match.';
  if (password.length < 6) return 'Password must be at least 6 characters.';
  if (!configured) return 'Add your Supabase keys first.';
  return null;
}

export function validateReset({ email }) {
  return email ? null : 'Please enter your email.';
}

/** True when sign-up returned a session (no email confirmation needed). */
export function signedInAfterSignUp(data) {
  return Boolean(data?.access_token || data?.session?.access_token);
}
