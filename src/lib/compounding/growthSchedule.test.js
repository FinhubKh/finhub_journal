import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRESET,
  FREQUENCY_OPTIONS,
  GROWTH_PRESETS,
  MAX_PERIODS,
  PRESET_BUTTONS,
  activeTierFor,
  addTier,
  applyRiskOverride,
  balanceTooltip,
  compactMoneyTick,
  effectiveTier,
  formatPct,
  formatRiskInput,
  nextTierId,
  periodUnit,
  planFromSimulation,
  presetState,
  removeTier,
  scheduleLabels,
  simulateGrowth,
  simulatedPeriods,
  stepHorizon,
  tierRates,
  updateTier,
} from './growthSchedule.js';

const TIERS = [
  { id: '1', from: 1, to: 2, lossCushion: 10, rr: 2 },
  { id: '2', from: 3, to: 4, lossCushion: 20, rr: 3 },
];
const run = (extra = {}) => simulateGrowth({ capital: '100', timeHorizon: '4', frequency: 'week', tiers: TIERS, overrides: {}, ...extra });

describe('presets and options', () => {
  it('lists the presets', () => {
    expect(PRESET_BUTTONS.map((b) => b.key)).toEqual(Object.keys(GROWTH_PRESETS));
    expect(DEFAULT_PRESET).toBe('spreadsheet');
    expect(FREQUENCY_OPTIONS.map((o) => o.label)).toEqual(['Per Week', 'Per Month']);
  });

  it('copies a preset so edits never touch it', () => {
    const s = presetState('conservativeBuffer');
    expect(s).toMatchObject({ capital: '1000', timeHorizon: '52' });
    s.tiers[0].lossCushion = 99;
    expect(GROWTH_PRESETS.conservativeBuffer.tiers[0].lossCushion).toBe(20);
    expect(presetState('nope')).toBeNull();
  });
});

describe('periodUnit', () => {
  it('names weeks and months', () => {
    expect(periodUnit('week')).toEqual({ short: 'Wk', long: 'Week', plural: 'weeks' });
    expect(periodUnit('month')).toEqual({ short: 'Mo', long: 'Month', plural: 'months' });
  });
});

describe('tiers', () => {
  it('finds the tier of a period, clamping to the ends', () => {
    expect(activeTierFor(3, TIERS).id).toBe('2');
    expect(activeTierFor(9, TIERS).id).toBe('2');
    expect(activeTierFor(0, TIERS).id).toBe('1');
    expect(activeTierFor(1, [])).toBeUndefined();
  });

  it('clamps cushion and RR like the simulation', () => {
    expect(effectiveTier({ lossCushion: 0, rr: 0 })).toEqual({ lossCushion: 1, rrRatio: 0.1 });
    expect(effectiveTier(undefined)).toEqual({ lossCushion: 10, rrRatio: 2.5 });
    expect(tierRates({ lossCushion: 20, rr: 3 })).toEqual({ riskPct: 5, returnPct: 15 });
    expect(tierRates({ lossCushion: 0, rr: 6 })).toEqual({ riskPct: 100, returnPct: 600 });
  });

  it('adds, updates and removes tiers', () => {
    const added = addTier(TIERS);
    expect(added[2]).toEqual({ id: '3', from: 5, to: 8, lossCushion: 30, rr: 3 });
    expect(addTier([])).toEqual([{ id: '1', from: 1, to: 4, lossCushion: 20, rr: 3 }]);
    expect(updateTier(TIERS, '2', 'rr', '4.5')[1].rr).toBe(4.5);
    expect(updateTier(TIERS, '2', 'from', '')[1].from).toBe(0);
    expect(removeTier(TIERS, '1')).toEqual([TIERS[1]]);
    expect(removeTier([TIERS[0]], '1')).toEqual([TIERS[0]]);
  });

  it('never reuses an id', () => {
    expect(nextTierId([{ id: '1' }, { id: '1732700000000' }])).toBe('1732700000001');
    expect(nextTierId([])).toBe('1');
    const twice = addTier(addTier(TIERS));
    expect(new Set(twice.map((t) => t.id)).size).toBe(4);
  });
});

describe('simulatedPeriods', () => {
  it('clamps the horizon to 1..520', () => {
    expect(simulatedPeriods('20')).toBe(20);
    expect(simulatedPeriods('')).toBe(1);
    expect(simulatedPeriods('0')).toBe(1);
    expect(simulatedPeriods('99999')).toBe(MAX_PERIODS);
    expect(simulatedPeriods('2.5')).toBe(2);
  });
});

describe('simulateGrowth', () => {
  it('risks capital / cushion and adds one win at the tier RR per period', () => {
    const sim = run();
    // 100 → +20 (10 risk × 2) → 120 → +24 → 144 → +21.6 (7.2 × 3) → 165.6 → +24.84 → 190.44
    expect(sim.rows.map((r) => [r.period, r.riskPerTrade, r.targetProfit])).toEqual([
      [1, 10, 20],
      [2, 12, 24],
      [3, 7.2, expect.closeTo(21.6, 10)],
      [4, expect.closeTo(8.28, 10), expect.closeTo(24.84, 10)],
    ]);
    expect(sim.finalBalance).toBeCloseTo(190.44, 10);
    expect(sim.totalReturnPct).toBeCloseTo(90.44, 10);
    expect(sim.rows[0]).toMatchObject({ startCap: 100, lossCushion: 10, rrRatio: 2, riskPercent: 10, targetReturnPct: 20, isOverridden: false });
    expect(sim.chartLabels).toEqual(['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4']);
    expect(sim.chartData[3]).toBeCloseTo(190.44, 10);
    expect(sim.principal).toBe(100);
    expect(sim.totalPeriods).toBe(4);
  });

  it('uses an override as the fixed risk of its period', () => {
    const sim = run({ overrides: { 2: 5 } });
    expect(sim.rows[1]).toMatchObject({ riskPerTrade: 5, targetProfit: 10, isOverridden: true });
    expect(sim.rows[1].riskPercent).toBeCloseTo(5 / 120 * 100, 10);
  });

  it('labels months and survives zero capital', () => {
    expect(run({ frequency: 'month' }).chartLabels[0]).toBe('Mo 1');
    expect(run({ capital: '' })).toMatchObject({ principal: 0, finalBalance: 0, totalReturnPct: 0 });
  });

  it('caps the rows at 500 and the periods at 520', () => {
    const sim = run({ timeHorizon: '100000' });
    expect(sim.totalPeriods).toBe(520);
    expect(sim.rows).toHaveLength(500);
    expect(sim.chartData).toHaveLength(520);
  });
});

describe('applyRiskOverride', () => {
  it('fills the rest of the block of 10', () => {
    expect(applyRiskOverride({}, 3, '12.5')).toEqual({ 3: 12.5, 4: 12.5, 5: 12.5, 6: 12.5, 7: 12.5, 8: 12.5, 9: 12.5, 10: 12.5 });
    expect(Object.keys(applyRiskOverride({}, 10, '1'))).toEqual(['10']);
    expect(applyRiskOverride({}, 11, '-4')[20]).toBe(0);
  });

  it('clears the rest of the block for an empty value', () => {
    const start = { 1: 2, 2: 2, 5: 2, 11: 2 };
    expect(applyRiskOverride(start, 2, '')).toEqual({ 1: 2, 11: 2 });
    expect(applyRiskOverride(start, 2, 'abc')).toEqual({ 1: 2, 11: 2 });
  });
});

describe('formatting', () => {
  it('formats the horizon steps, percents, risk inputs and ticks', () => {
    expect(stepHorizon('20', -10)).toBe('10');
    expect(stepHorizon('5', -10)).toBe('1');
    expect(stepHorizon('515', 10)).toBe('520');
    expect(stepHorizon('', 1)).toBe('2');
    expect(formatPct(1234.5)).toBe('1,234.50');
    expect(formatRiskInput(0.5)).toBe('0.5000');
    expect(formatRiskInput(12.345)).toBe('12.35');
    expect(compactMoneyTick(2_500_000_000)).toBe('$2.5B');
    expect(compactMoneyTick(3_400_000)).toBe('$3.4M');
    expect(compactMoneyTick(12_400)).toBe('$12k');
    expect(compactMoneyTick(250)).toBe('$250');
    expect(balanceTooltip(1234)).toBe('Balance: $1,234.00');
  });

  it('labels the HUD in the chosen unit', () => {
    const sim = run();
    expect(scheduleLabels(sim, 'week')).toEqual({ finalBalance: 'Final Balance (Wk 4)', periods: '4 weeks', totalReturn: '+90.44%' });
    expect(scheduleLabels(sim, 'month')).toMatchObject({ finalBalance: 'Final Balance (Mo 4)', periods: '4 months' });
  });
});

describe('planFromSimulation', () => {
  it('prefills the plan from period 1 and the final balance', () => {
    const sim = run();
    expect(planFromSimulation(sim)).toEqual({ startingBalance: 100, targetBalance: sim.finalBalance, targetProfitPercent: 20, riskPercent: 10 });
    expect(planFromSimulation({ principal: 0, finalBalance: 5e12, rows: [] })).toEqual({
      startingBalance: 0,
      targetBalance: 999999999999,
      targetProfitPercent: 60,
      riskPercent: 10,
    });
  });
});

describe('overflowing runs', () => {
  it('shows a dash instead of Infinity or NaN', () => {
    expect(formatPct(Infinity)).toBe('—');
    expect(formatPct(NaN)).toBe('—');
    expect(formatRiskInput(Infinity)).toBe('');
    expect(scheduleLabels({ totalPeriods: 520, totalReturnPct: NaN }, 'weekly').totalReturn).toBe('—');
  });
});
