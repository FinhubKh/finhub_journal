import { describe, expect, it } from 'vitest';
import {
  COMPARISON_ROWS, DEFAULT_PLANS, cardLine, comparisonCell, hasHighlight, planPricing, plansFromRows, statValue, yearlySavingsLabel, yearlySavingsPct,
} from './pricing.js';

const [basic, pro, ultra] = DEFAULT_PLANS;

describe('planPricing', () => {
  it('shows Free for Basic', () => {
    expect(planPricing(basic, 'month')).toMatchObject({ free: true, priceLabel: 'Free', listLabel: null, discountPct: null });
  });

  it('shows the discounted monthly price with the list price struck', () => {
    expect(planPricing(pro, 'month')).toMatchObject({ priceLabel: '$14.99', listLabel: '$20', unit: '/ month', discountPct: 25 });
    expect(planPricing(ultra, 'month')).toMatchObject({ priceLabel: '$199.99', listLabel: '$250', discountPct: 20 });
  });

  it('shows yearly as ten months and the monthly equivalent', () => {
    expect(planPricing(pro, 'year')).toMatchObject({ priceLabel: '$149.90', listLabel: '$200', unit: '/ year', perMonthLabel: '$12.49 / month' });
  });
});

describe('yearlySavingsPct', () => {
  it('is 2 months free = 17%', () => {
    expect(yearlySavingsPct(DEFAULT_PLANS)).toBe(17);
  });
});

describe('plansFromRows', () => {
  it('falls back to the defaults without rows', () => {
    expect(plansFromRows(null)).toBe(DEFAULT_PLANS);
    expect(plansFromRows([])).toBe(DEFAULT_PLANS);
  });

  it('maps rows, sorts, and derives yearly when the columns are missing', () => {
    const out = plansFromRows([
      { key: 'pro', name: 'Pro', sort_order: 2, list_price_cents: 2000, price_cents: 1499, features: {}, limits: { accounts: 5 } },
      { key: 'basic', name: 'Basic', sort_order: 1, list_price_cents: 0, price_cents: 0, features: {}, limits: {} },
    ]);
    expect(out.map((p) => p.key)).toEqual(['basic', 'pro']);
    expect(out[1]).toMatchObject({ cents: 1499, yearlyCents: 14990, yearlyListCents: 20000 });
  });
});

describe('hasHighlight', () => {
  it('reads feature flags and unlimited limits', () => {
    const ai = { feature: 'ai_advisor_extras' };
    const layouts = { unlimited: 'chart_layouts' };
    expect(hasHighlight(basic, ai)).toBe(false);
    expect(hasHighlight(pro, ai)).toBe(true);
    expect(hasHighlight(pro, layouts)).toBe(false);
    expect(hasHighlight(ultra, layouts)).toBe(true);
  });
});

describe('yearlySavingsLabel / statValue', () => {
  it('shows the dollar saving of paying yearly', () => {
    expect(yearlySavingsLabel(pro)).toBe('Save $29.98 a year');
    expect(yearlySavingsLabel(ultra)).toBe('Save $399.98 a year');
    expect(yearlySavingsLabel(basic)).toBeNull();
  });

  it('reads headline numbers, null as Unlimited', () => {
    expect(statValue(basic, 'accounts')).toBe('2');
    expect(statValue(ultra, 'accounts')).toBe('Unlimited');
    expect(statValue(basic, 'backtests')).toBe('10');
  });
});

describe('cardLine', () => {
  const row = (key) => COMPARISON_ROWS.find((r) => r.key === key);
  it('words a limit, with singular and unlimited', () => {
    expect(cardLine(row('accounts'), basic)).toBe('2 trading accounts');
    expect(cardLine(row('chart_layouts'), basic)).toBe('1 saved chart layout');
    expect(cardLine(row('ai_credits_per_day'), basic)).toBe('3 AI analyses per day');
    expect(cardLine(row('accounts'), ultra)).toBe('Unlimited trading accounts');
    expect(cardLine(row('ai_advisor_extras'), basic)).toBeNull();
    expect(cardLine(row('terminal'), basic)).toBe('Trade Terminal');
  });
});

describe('money formatting', () => {
  it('uses thousands separators', () => {
    expect(planPricing(ultra, 'year')).toMatchObject({ priceLabel: '$1,999.90', listLabel: '$2,500' });
  });
});

describe('comparisonCell', () => {
  const row = (key) => COMPARISON_ROWS.find((r) => r.key === key);
  it('reads limits, features and always-on rows', () => {
    expect(comparisonCell(row('accounts'), basic)).toBe('2');
    expect(comparisonCell(row('accounts'), ultra)).toBe('Unlimited');
    expect(comparisonCell(row('ai_advisor_extras'), basic)).toBe(false);
    expect(comparisonCell(row('ai_advisor_extras'), pro)).toBe(true);
    expect(comparisonCell(row('terminal'), basic)).toBe(true);
  });
});
