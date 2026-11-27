/**
 * Growth schedule simulator ("Risk de-escalation simulator"): risk per trade = capital / loss
 * cushion, one winning trade per period at the tier's RR, with per-period risk overrides.
 * Shared by classic (GrowthScheduleSimulator) and v2 (GrowthSimulator) through useGrowthSchedule.
 */
import { formatMoney } from './formatMoney.js';

export const GROWTH_PRESETS = {
  spreadsheet: {
    name: 'Spreadsheet Loss-Buffer Plan (10 → 40 Losses Buffer)',
    capital: '100',
    timeHorizon: '20',
    tiers: [
      { id: '1', from: 1, to: 4, lossCushion: 10, rr: 6 },
      { id: '2', from: 5, to: 8, lossCushion: 20, rr: 6 },
      { id: '3', from: 9, to: 12, lossCushion: 30, rr: 6 },
      { id: '4', from: 13, to: 20, lossCushion: 40, rr: 6 },
    ],
  },
  conservativeBuffer: {
    name: 'Conservative Buffer (20 → 50 Losses Buffer)',
    capital: '1000',
    timeHorizon: '52',
    tiers: [
      { id: '1', from: 1, to: 12, lossCushion: 20, rr: 3 },
      { id: '2', from: 13, to: 26, lossCushion: 30, rr: 3 },
      { id: '3', from: 27, to: 52, lossCushion: 50, rr: 3 },
    ],
  },
  ultraConservative: {
    name: 'Ultra Conservative (50 → 100 Losses Buffer)',
    capital: '10000',
    timeHorizon: '52',
    tiers: [
      { id: '1', from: 1, to: 12, lossCushion: 50, rr: 2.5 },
      { id: '2', from: 13, to: 26, lossCushion: 75, rr: 2.5 },
      { id: '3', from: 27, to: 52, lossCushion: 100, rr: 2.5 },
    ],
  },
};

/** The preset buttons, in order. */
export const PRESET_BUTTONS = [
  { key: 'spreadsheet', label: 'Spreadsheet Loss Buffer (10 → 40 Losses)' },
  { key: 'conservativeBuffer', label: 'Conservative Buffer (20 → 50 Losses)' },
  { key: 'ultraConservative', label: 'Ultra Conservative (50 → 100 Losses)' },
];

export const DEFAULT_PRESET = 'spreadsheet';

export const FREQUENCY_OPTIONS = [
  { value: 'week', label: 'Per Week' },
  { value: 'month', label: 'Per Month' },
];

/** The time-horizon field's range; the slider stops at SLIDER_MAX_PERIODS. */
export const MAX_PERIODS = 520;
export const SLIDER_MAX_PERIODS = 104;
/** The schedule table lists at most this many periods (the chart shows them all). */
export const MAX_SCHEDULE_ROWS = 500;

/** Words for a frequency: 'week' → Wk / Week / weeks, 'month' → Mo / Month / months. */
export function periodUnit(frequency) {
  return frequency === 'week'
    ? { short: 'Wk', long: 'Week', plural: 'weeks' }
    : { short: 'Mo', long: 'Month', plural: 'months' };
}

/** A copy of a preset's inputs, or null for an unknown key. */
export function presetState(key) {
  const p = GROWTH_PRESETS[key];
  if (!p) return null;
  return { capital: p.capital, timeHorizon: p.timeHorizon, tiers: p.tiers.map((t) => ({ ...t })) };
}

/** The tier covering `period`; before the first tier the first, after the last the last. */
export function activeTierFor(period, sortedTiers) {
  let tier = sortedTiers.find((t) => period >= t.from && period <= t.to);
  if (!tier && sortedTiers.length > 0) {
    tier = period < sortedTiers[0].from ? sortedTiers[0] : sortedTiers[sortedTiers.length - 1];
  }
  return tier;
}

/** The cushion and RR the simulation uses for a tier: cushion at least 1 (10 without a tier), RR at least 0.1 (2.5). */
export function effectiveTier(tier) {
  return {
    lossCushion: Math.max(1, tier ? tier.lossCushion : 10),
    rrRatio: Math.max(0.1, tier ? tier.rr : 2.5),
  };
}

/** A tier's risk % per trade and return % per win, as the simulation applies them. */
export function tierRates(tier) {
  const { lossCushion, rrRatio } = effectiveTier(tier);
  const riskPct = 100 / lossCushion;
  return { riskPct, returnPct: riskPct * rrRatio };
}

/** Number of periods simulated: the horizon field clamped to 1..MAX_PERIODS. */
export function simulatedPeriods(timeHorizon) {
  return Math.min(MAX_PERIODS, Math.max(1, Math.floor(Number(timeHorizon)) || 1));
}

/**
 * Runs the schedule. `overrides` maps a period number to a fixed risk per trade ($).
 * Returns the rows (at most MAX_SCHEDULE_ROWS), the chart series and the totals.
 */
export function simulateGrowth({ capital, timeHorizon, frequency, tiers, overrides }) {
  const principal = Math.max(0, Number(capital) || 0);
  const totalPeriods = simulatedPeriods(timeHorizon);
  const unit = periodUnit(frequency);
  const sortedTiers = [...tiers].sort((a, b) => a.from - b.from);
  const rows = [];
  const chartLabels = [];
  const chartData = [];
  let balance = principal;

  for (let period = 1; period <= totalPeriods; period++) {
    const startCap = balance;
    const activeTier = activeTierFor(period, sortedTiers);
    const { lossCushion, rrRatio } = effectiveTier(activeTier);
    const isOverridden = overrides[period] !== undefined;
    const riskPerTrade = isOverridden ? overrides[period] : startCap / lossCushion;
    const targetProfit = riskPerTrade * rrRatio;
    const riskPercent = startCap > 0 ? (riskPerTrade / startCap) * 100 : 0;
    const targetReturnPct = startCap > 0 ? (targetProfit / startCap) * 100 : 0;
    balance += targetProfit;

    chartLabels.push(`${unit.short} ${period}`);
    chartData.push(balance);
    if (period <= MAX_SCHEDULE_ROWS) {
      rows.push({
        period,
        startCap,
        activeTier,
        lossCushion,
        rrRatio,
        riskPerTrade,
        riskPercent,
        targetProfit,
        targetReturnPct,
        endBalance: balance,
        isOverridden,
      });
    }
  }

  return {
    principal,
    totalPeriods,
    rows,
    chartLabels,
    chartData,
    finalBalance: balance,
    totalReturnPct: principal > 0 ? ((balance - principal) / principal) * 100 : 0,
  };
}

/**
 * A risk edit on `period` applies to it and the rest of its block of 10 (period 3 → 3..10).
 * An empty or non-numeric value removes those overrides; negatives become 0.
 */
export function applyRiskOverride(overrides, period, rawValue) {
  const blockEnd = Math.ceil(period / 10) * 10;
  const parsed = parseFloat(rawValue);
  const next = { ...overrides };
  for (let i = period; i <= blockEnd; i++) {
    if (Number.isNaN(parsed) || rawValue === '') delete next[i];
    else next[i] = Math.max(0, parsed);
  }
  return next;
}

/** A tier id not used by any tier. */
export function nextTierId(tiers) {
  return String(tiers.reduce((max, t) => Math.max(max, Number(t.id) || 0), 0) + 1);
}

/** Adds a 4-period tier after the last one, 10 losses more cushion, same RR. */
export function addTier(tiers) {
  const last = tiers[tiers.length - 1];
  const from = last ? last.to + 1 : 1;
  return [
    ...tiers,
    {
      id: nextTierId(tiers),
      from,
      to: from + 3,
      lossCushion: last ? last.lossCushion + 10 : 20,
      rr: last ? last.rr : 3,
    },
  ];
}

/** Sets one numeric tier field (from, to, lossCushion or rr). */
export function updateTier(tiers, id, field, value) {
  return tiers.map((t) => (t.id === id ? { ...t, [field]: Number(value) } : t));
}

/** Removes a tier, keeping at least one. */
export function removeTier(tiers, id) {
  if (tiers.length <= 1) return tiers;
  return tiers.filter((t) => t.id !== id);
}

/** The horizon after a −10 / −1 / +1 / +10 button, as a field string (1..MAX_PERIODS). */
export function stepHorizon(timeHorizon, delta) {
  const n = (Number(timeHorizon) || 1) + delta;
  return String(Math.min(MAX_PERIODS, Math.max(1, n)));
}

const pctFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "12.50" (two decimals, grouped). */
export function formatPct(value) {
  // A long, aggressive run can overflow to Infinity (and Infinity / Infinity is NaN).
  if (!Number.isFinite(value)) return '—';
  return pctFormatter.format(value);
}

/** The risk input's text: 4 decimals under $1, else 2. */
export function formatRiskInput(value) {
  if (!Number.isFinite(value)) return ''; // a number input rejects "Infinity"
  return value < 1 ? value.toFixed(4) : value.toFixed(2);
}

/** Compact y-axis money: $1.2B, $3.4M, $12k, else $value. */
export function compactMoneyTick(value) {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value}`;
}

/** The chart tooltip: "Balance: $1,234.00". */
export function balanceTooltip(value) {
  return `Balance: ${formatMoney(value)}`;
}

/** HUD and chart-badge labels, in the frequency's unit. */
export function scheduleLabels(simulation, frequency) {
  const unit = periodUnit(frequency);
  return {
    finalBalance: `Final Balance (${unit.short} ${simulation.totalPeriods})`,
    periods: `${simulation.totalPeriods} ${unit.plural}`,
    totalReturn: Number.isFinite(simulation.totalReturnPct) ? `+${formatPct(simulation.totalReturnPct)}%` : '—',
  };
}

/** "Save as plan": the create-plan form prefill (period 1's rates, the final balance as target). */
export function planFromSimulation(simulation) {
  return {
    startingBalance: simulation.principal,
    targetBalance: Math.min(999999999999, simulation.finalBalance),
    targetProfitPercent: simulation.rows[0]?.targetReturnPct || 60,
    riskPercent: simulation.rows[0]?.riskPercent || 10,
  };
}
