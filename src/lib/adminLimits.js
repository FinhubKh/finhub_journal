/** Per-user account / backtest limits in the admin console: drafts, checks, payloads and copy. */

export const MAX_LIMIT = 1000;

export const LIMITS_COPY = {
  notConfigured: 'Limits are not configured yet. Run backend/migrations/2026-10-23_admin_user_limits.sql in Supabase.',
  intro: 'Applies to every user without a custom limit. To give one user a different limit, open them from the Users tab.',
  lowering: 'Lowering a limit never deletes anything — users above it keep what they have but can\'t create more.',
  defaultsSaved: 'Default limits saved. They apply to new creations immediately.',
  userHint: 'Leave blank to use the platform default.',
  userSaved: 'Limits saved.',
  saveFailed: 'Could not save limits.',
};

/** A platform default: a whole number 0–1000 (blank is not allowed). */
export function parseLimit(value, name) {
  const n = Number(value);
  if (value === '' || !Number.isInteger(n) || n < 0 || n > MAX_LIMIT) {
    throw new Error(`${name} must be a whole number between 0 and ${MAX_LIMIT}.`);
  }
  return n;
}

/** A user override: blank → null (use the platform default); otherwise a whole number 0–1000. */
export function parseOverride(value, name) {
  if (String(value).trim() === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_LIMIT) {
    throw new Error(`${name} must be blank or a whole number between 0 and ${MAX_LIMIT}.`);
  }
  return n;
}

export function emptyLimitsDraft() {
  return { maxTradingAccounts: '', maxBacktests: '' };
}

/** Form text for the platform defaults (`limits` from adminFetchAppLimits). */
export function appLimitsDraft(limits) {
  return { maxTradingAccounts: String(limits.maxTradingAccounts), maxBacktests: String(limits.maxBacktests) };
}

function overrideText(value) {
  return value == null ? '' : String(value);
}

/** Form text for one user's overrides (a row from admin_list_users). */
export function userLimitsDraft(row) {
  return {
    maxTradingAccounts: overrideText(row?.max_trading_accounts_override),
    maxBacktests: overrideText(row?.max_backtests_override),
  };
}

/** Throws with the field's message when a value is out of range. */
export function appLimitsPayload(form) {
  return {
    maxTradingAccounts: parseLimit(form.maxTradingAccounts, 'Trading accounts'),
    maxBacktests: parseLimit(form.maxBacktests, 'Backtesting strategies'),
  };
}

/** Throws with the field's message when a value is out of range. */
export function userLimitsPayload(form) {
  return {
    maxTradingAccounts: parseOverride(form.maxTradingAccounts, 'Trading accounts'),
    maxBacktests: parseOverride(form.maxBacktests, 'Backtesting strategies'),
  };
}

export const RESET_LIMITS = Object.freeze({ maxTradingAccounts: null, maxBacktests: null });

export function hasLimitOverride(row) {
  return row?.max_trading_accounts_override != null || row?.max_backtests_override != null;
}

/** " 2 users have a custom limit." (leading space), or '' for none. */
export function overrideCountNote(count) {
  if (!(count > 0)) return '';
  return ` ${count} user${count === 1 ? ' has' : 's have'} a custom limit.`;
}

/** Placeholder of a blank override field: the platform default it falls back to. */
export function defaultLimitPlaceholder(defaults, key) {
  return defaults ? `Default (${defaults[key]})` : 'Default';
}
