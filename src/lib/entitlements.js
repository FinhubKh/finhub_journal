/**
 * What a plan allows, as returned by the `my_entitlements()` RPC. The server decides; this only reads it.
 * A limit of null means unlimited. See docs/specs/2026-12-17-tiers-foundation.md.
 */

export const PLAN_OPTIONS = Object.freeze([
  { value: 'basic', label: 'Basic' },
  { value: 'pro', label: 'Pro' },
  { value: 'ultra', label: 'Ultra' },
]);

/**
 * Used before the tiers migration is applied or when the call fails: nothing is locked, so a missing
 * migration or a network blip never takes a feature away.
 */
export const UNMANAGED_ENTITLEMENTS = Object.freeze({
  planKey: 'basic',
  planName: 'Basic',
  status: 'active',
  periodEnd: null,
  isAdmin: false,
  features: {},
  limits: {},
  managed: false,
});

/** Used while a signed-in plan is loading or the entitlements call failed: paid features stay locked. */
export const LOCKED_ENTITLEMENTS = Object.freeze({
  planKey: 'locked',
  planName: 'Locked',
  status: 'locked',
  periodEnd: null,
  isAdmin: false,
  features: {},
  limits: {},
  managed: true,
  locked: true,
});

export function normalizeEntitlements(raw) {
  if (!raw || typeof raw !== 'object' || !raw.plan_key) return UNMANAGED_ENTITLEMENTS;
  return {
    planKey: String(raw.plan_key),
    planName: String(raw.plan_name || raw.plan_key),
    status: String(raw.status || 'active'),
    periodEnd: raw.current_period_end || null,
    isAdmin: raw.is_admin === true,
    features: raw.features && typeof raw.features === 'object' ? raw.features : {},
    limits: raw.limits && typeof raw.limits === 'object' ? raw.limits : {},
    managed: true,
  };
}

/** True when the plan has the feature. Unmanaged (no tiers yet) allows everything. */
export function hasFeature(ent, key) {
  if (!ent || ent.managed === false) return true;
  return ent.features?.[key] === true;
}

/** The numeric limit, or null when unlimited (or unmanaged / not set). */
export function limitFor(ent, key) {
  if (!ent || ent.managed === false) return null;
  if (ent.locked) return 0;
  const v = ent.limits?.[key];
  return typeof v === 'number' ? v : null;
}

/** Can the user have one more, given how many they have now? */
export function withinLimit(ent, key, currentCount) {
  const limit = limitFor(ent, key);
  return limit === null || currentCount < limit;
}

/** "$14.99" from cents; "Free" for 0. */
export function formatPlanPrice(cents, currency = 'USD') {
  if (!cents) return 'Free';
  const amount = cents / 100;
  const text = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return currency === 'USD' ? `$${text}` : `${text} ${currency}`;
}
