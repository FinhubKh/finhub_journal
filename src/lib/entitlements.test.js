import { describe, expect, it } from 'vitest';
import {
  entitlementsLoading,
  UNMANAGED_ENTITLEMENTS, formatPlanPrice, hasFeature, limitFor, normalizeEntitlements, withinLimit,
} from './entitlements.js';

const basic = normalizeEntitlements({
  plan_key: 'basic', plan_name: 'Basic', status: 'active', is_admin: false,
  features: { terminal: true, ai_advisor_extras: false },
  limits: { accounts: 2, chart_layouts: null },
});

describe('normalizeEntitlements', () => {
  it('maps the RPC row', () => {
    expect(basic).toMatchObject({ planKey: 'basic', planName: 'Basic', isAdmin: false, managed: true });
  });

  it('falls back to unmanaged for a missing or empty row', () => {
    expect(normalizeEntitlements(null)).toBe(UNMANAGED_ENTITLEMENTS);
    expect(normalizeEntitlements({})).toBe(UNMANAGED_ENTITLEMENTS);
  });
});

describe('hasFeature / limitFor / withinLimit', () => {
  it('checks features on a managed plan', () => {
    expect(hasFeature(basic, 'terminal')).toBe(true);
    expect(hasFeature(basic, 'ai_advisor_extras')).toBe(false);
    expect(hasFeature(basic, 'unknown')).toBe(false);
  });

  it('allows everything when unmanaged', () => {
    expect(hasFeature(UNMANAGED_ENTITLEMENTS, 'ai_advisor_extras')).toBe(true);
    expect(limitFor(UNMANAGED_ENTITLEMENTS, 'accounts')).toBeNull();
    expect(withinLimit(UNMANAGED_ENTITLEMENTS, 'accounts', 99)).toBe(true);
  });

  it('reads limits; null is unlimited', () => {
    expect(limitFor(basic, 'accounts')).toBe(2);
    expect(limitFor(basic, 'chart_layouts')).toBeNull();
    expect(withinLimit(basic, 'accounts', 1)).toBe(true);
    expect(withinLimit(basic, 'accounts', 2)).toBe(false);
    expect(withinLimit(basic, 'chart_layouts', 500)).toBe(true);
  });
});

describe('formatPlanPrice', () => {
  it('formats cents', () => {
    expect(formatPlanPrice(0)).toBe('Free');
    expect(formatPlanPrice(1499)).toBe('$14.99');
    expect(formatPlanPrice(2000)).toBe('$20');
    expect(formatPlanPrice(19999)).toBe('$199.99');
  });
});

describe('entitlementsLoading', () => {
  it('is loading from the first render for a signed-in user until their plan has loaded, and while refreshing', () => {
    expect(entitlementsLoading({ userId: 'u1', loadedFor: null, refreshing: 0 })).toBe(true);
    expect(entitlementsLoading({ userId: 'u1', loadedFor: 'u0', refreshing: 0 })).toBe(true);
    expect(entitlementsLoading({ userId: 'u1', loadedFor: 'u1', refreshing: 0 })).toBe(false);
    expect(entitlementsLoading({ userId: 'u1', loadedFor: 'u1', refreshing: 1 })).toBe(true);
    expect(entitlementsLoading({ userId: null, loadedFor: null, refreshing: 1 })).toBe(false);
  });
});
