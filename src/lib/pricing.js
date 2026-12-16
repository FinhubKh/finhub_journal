/**
 * The pricing page's data and maths. DEFAULT_PLANS mirrors the seed in 2026-12-17_tiers.sql and the yearly
 * prices in 2026-12-19_plans_yearly_prices.sql, so the page renders before (or without) the `plans` fetch.
 * Prices are cents; a limit of null means unlimited.
 */

export const INTERVALS = Object.freeze([
  { id: 'month', label: 'Monthly' },
  { id: 'year', label: 'Yearly' },
]);

export const DEFAULT_INTERVAL = 'year';

/** Where "Contact us to upgrade" goes. Empty until the team gives a link: the button then reads "Coming soon". */
export const UPGRADE_CONTACT_URL = '';

export const PLAN_TAGLINES = Object.freeze({
  basic: 'For traders just getting started',
  pro: 'For active traders who want an edge',
  ultra: 'For professional and funded traders',
});

export const DEFAULT_PLANS = Object.freeze([
  {
    key: 'basic', name: 'Basic', sortOrder: 1, currency: 'USD',
    listCents: 0, cents: 0, yearlyListCents: 0, yearlyCents: 0,
    features: { terminal: true, ai_advisor_extras: false, priority_support: false },
    limits: { accounts: 2, ai_credits_per_day: 3, chart_layouts: 1, chart_indicators: 3, backtests: 10, trade_images: 20 },
  },
  {
    key: 'pro', name: 'Pro', sortOrder: 2, currency: 'USD',
    listCents: 2000, cents: 1499, yearlyListCents: 20000, yearlyCents: 14990,
    features: { terminal: true, ai_advisor_extras: true, priority_support: false },
    limits: { accounts: 5, ai_credits_per_day: 20, chart_layouts: 10, chart_indicators: 10, backtests: 25, trade_images: null },
  },
  {
    key: 'ultra', name: 'Ultra', sortOrder: 3, currency: 'USD',
    listCents: 25000, cents: 19999, yearlyListCents: 250000, yearlyCents: 199990,
    features: { terminal: true, ai_advisor_extras: true, priority_support: true },
    limits: { accounts: null, ai_credits_per_day: 60, chart_layouts: null, chart_indicators: null, backtests: null, trade_images: null },
  },
]);

/** Rows of the comparison table, in order. `kind` 'limit' reads plan.limits[key], 'feature' plan.features[key], 'always' is on every plan. */
export const COMPARISON_ROWS = Object.freeze([
  { kind: 'limit', key: 'accounts', label: 'Trading accounts' },
  { kind: 'limit', key: 'ai_credits_per_day', label: 'AI analyses per day' },
  { kind: 'feature', key: 'ai_advisor_extras', label: 'AI Advisor: game plan, audit, what-if' },
  { kind: 'limit', key: 'backtests', label: 'Saved backtests' },
  { kind: 'limit', key: 'chart_layouts', label: 'Saved chart layouts' },
  { kind: 'limit', key: 'chart_indicators', label: 'Indicators per chart' },
  { kind: 'limit', key: 'trade_images', label: 'Trade screenshots' },
  { kind: 'always', key: 'terminal', label: 'Trade Terminal' },
  { kind: 'always', key: 'history', label: 'Unlimited trade history' },
  { kind: 'always', key: 'calendar', label: 'Calendar, heatmap and equity curve' },
  { kind: 'feature', key: 'priority_support', label: 'Priority support' },
]);

/** Plan rows from the `plans` table (snake_case) to the shape above. Falls back to the defaults. */
export function plansFromRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return DEFAULT_PLANS;
  const byKey = Object.fromEntries(DEFAULT_PLANS.map((p) => [p.key, p]));
  return rows
    .map((r) => {
      const d = byKey[r.key];
      return {
        key: r.key,
        name: r.name,
        sortOrder: Number(r.sort_order) || 0,
        currency: r.currency || 'USD',
        listCents: Number(r.list_price_cents) || 0,
        cents: Number(r.price_cents) || 0,
        // Before the yearly migration the columns are missing: use 10x monthly (2 months free).
        yearlyListCents: r.yearly_list_price_cents ?? (Number(r.list_price_cents) || 0) * 10,
        yearlyCents: r.yearly_price_cents ?? (Number(r.price_cents) || 0) * 10,
        features: r.features || d?.features || {},
        limits: r.limits || d?.limits || {},
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function money(cents, currency) {
  const amount = cents / 100;
  const text = amount.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return currency === 'USD' ? `$${text}` : `${text} ${currency}`;
}

/**
 * What to show for a plan and billing interval. `perMonthLabel` is the monthly equivalent of a yearly price.
 * `discountPct` is how much below the list price the charged price is (null when there is no discount).
 */
export function planPricing(plan, interval) {
  const yearly = interval === 'year';
  const cents = yearly ? plan.yearlyCents : plan.cents;
  const listCents = yearly ? plan.yearlyListCents : plan.listCents;
  const free = cents === 0;
  const discountPct = !free && listCents > cents ? Math.round((1 - cents / listCents) * 100) : null;
  return {
    free,
    priceLabel: free ? 'Free' : money(cents, plan.currency),
    listLabel: !free && listCents > cents ? money(listCents, plan.currency) : null,
    unit: free ? '' : yearly ? '/ year' : '/ month',
    perMonthLabel: yearly && !free ? `${money(Math.round(cents / 12), plan.currency)} / month` : null,
    discountPct,
  };
}

/** "Save $29.98 a year": what yearly saves over twelve monthly payments. Null for free plans or no saving. */
export function yearlySavingsLabel(plan) {
  const saved = plan.cents * 12 - plan.yearlyCents;
  return plan.cents > 0 && plan.yearlyCents > 0 && saved > 0 ? `Save ${money(saved, plan.currency)} a year` : null;
}

/** The headline numbers shown big on each plan card, in order. */
export const STAT_ROWS = Object.freeze([
  { key: 'accounts', label: 'Trading accounts' },
  { key: 'ai_credits_per_day', label: 'AI analyses / day' },
  { key: 'backtests', label: 'Saved backtests' },
  { key: 'chart_layouts', label: 'Chart layouts' },
]);

/** Short ticked lines under the numbers (features a plan has). */
export const HIGHLIGHT_FEATURES = Object.freeze([
  { label: 'Full AI Advisor', feature: 'ai_advisor_extras' },
  { label: 'Unlimited chart layouts', unlimited: 'chart_layouts' },
  { label: 'Unlimited indicators per chart', unlimited: 'chart_indicators' },
]);

/** Does this plan have the highlighted line? A feature flag, or a limit that is unlimited (null). */
export function hasHighlight(plan, item) {
  if (item.feature) return plan.features?.[item.feature] === true;
  return plan.limits?.[item.unlimited] === null;
}

/** Big-number text for a limit: the number, or "Unlimited". */
export function statValue(plan, key) {
  const v = plan.limits?.[key];
  return v === null || v === undefined ? 'Unlimited' : String(v);
}

/** "Save 17%" badge for the Yearly switch: how much cheaper a year is than 12 monthly payments (largest across plans). */
export function yearlySavingsPct(plans) {
  let best = 0;
  for (const p of plans) {
    if (p.cents > 0 && p.yearlyCents > 0) best = Math.max(best, Math.round((1 - p.yearlyCents / (p.cents * 12)) * 100));
  }
  return best;
}

/** Cell value for the comparison table: true/false are tick/dash, a string is shown as text. */
export function comparisonCell(row, plan) {
  if (row.kind === 'always') return true;
  if (row.kind === 'feature') return plan.features?.[row.key] === true;
  const v = plan.limits?.[row.key];
  return v === null || v === undefined ? 'Unlimited' : String(v);
}

const LIMIT_LINES = {
  accounts: (n) => `${n} trading account${n === 1 ? '' : 's'}`,
  ai_credits_per_day: (n) => `${n} AI ${n === 1 ? 'analysis' : 'analyses'} per day`,
  backtests: (n) => `${n} saved backtest${n === 1 ? '' : 's'}`,
  chart_layouts: (n) => `${n} saved chart layout${n === 1 ? '' : 's'}`,
  chart_indicators: (n) => `${n} indicator${n === 1 ? '' : 's'} per chart`,
  trade_images: (n) => `${n} trade screenshot${n === 1 ? '' : 's'}`,
};

/** One bullet for a plan card, or null when the plan does not have it. "Unlimited" replaces the number. */
export function cardLine(row, plan) {
  const cell = comparisonCell(row, plan);
  if (cell === false) return null;
  if (cell === true) return row.label;
  const unlimited = cell === 'Unlimited';
  const line = LIMIT_LINES[row.key]?.(unlimited ? 2 : Number(cell));
  if (!line) return `${cell} ${row.label.toLowerCase()}`;
  return unlimited ? `Unlimited ${line.replace(/^2 /, '')}` : line;
}
