import { describe, expect, it } from 'vitest';
import {
  SETTINGS_SAVE_DELAY,
  SETTINGS_SECTIONS,
  exportFileName,
  settingsPayload,
  settingsSnapshot,
} from './planSettings.js';

const CONFIG = {
  startingBalance: 100,
  targetBalance: 1000,
  targetProfitPercent: 10,
  riskPercent: 2,
  riskRewardRatio: 3,
  stopLossPips: 20,
  stopLossPoints: undefined,
  lotSizeMethod: 'fixed_risk_pips',
  pipValuePerLot: 10,
  pointValuePerLot: 1,
};

describe('SETTINGS_SECTIONS', () => {
  it('has the classic fields in order', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.title)).toEqual(['Capital & targets', 'Lot sizing']);
    expect(SETTINGS_SECTIONS.flatMap((s) => s.fields.map((f) => f.key))).toEqual([
      'startingBalance', 'targetBalance', 'targetProfitPercent', 'riskPercent',
      'riskRewardRatio', 'lotSizeMethod', 'stopLossPips', 'stopLossPoints', 'pipValuePerLot', 'pointValuePerLot',
    ]);
    expect(SETTINGS_SECTIONS[1].fields[1].options.map((o) => o.value)).toEqual(['fixed_risk_pips', 'fixed_risk_points', 'percent_of_balance']);
    expect(SETTINGS_SAVE_DELAY).toBe(700);
  });
});

describe('settingsSnapshot', () => {
  it('compares form strings with saved numbers', () => {
    const form = { ...CONFIG, startingBalance: '100', targetBalance: '1000.00', stopLossPoints: '' };
    expect(settingsSnapshot(form)).toBe(settingsSnapshot(CONFIG));
    expect(settingsSnapshot({ ...form, riskPercent: '2.5' })).not.toBe(settingsSnapshot(CONFIG));
  });
});

describe('settingsPayload', () => {
  const account = { startingBalance: 100, targetBalance: 1000, targetProfitPercent: 10, riskPercent: 2, riskRewardRatio: 3 };

  it('parses the form', () => {
    expect(settingsPayload({ ...CONFIG, startingBalance: '250', stopLossPoints: '15' }, account)).toEqual({
      ...CONFIG,
      startingBalance: 250,
      stopLossPoints: 15,
    });
  });

  it('falls back for unparseable or blank values', () => {
    const payload = settingsPayload({
      ...CONFIG,
      startingBalance: 'abc',
      riskPercent: 'x',
      stopLossPips: '',
      stopLossPoints: null,
      pipValuePerLot: 'y',
      pointValuePerLot: 'z',
    }, { ...account, riskPercent: undefined });
    expect(payload).toMatchObject({
      startingBalance: 100,
      riskPercent: 2,
      stopLossPips: null,
      stopLossPoints: null,
      pipValuePerLot: 10,
      pointValuePerLot: 1,
    });
  });
});

describe('exportFileName', () => {
  it('names the CSV after the plan', () => {
    expect(exportFileName({ name: 'Gold run' })).toBe('Gold run-trades.csv');
    expect(exportFileName({ name: '' })).toBe('compounding-trades.csv');
  });
});
