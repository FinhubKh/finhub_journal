import { describe, expect, it } from 'vitest';
import { accountToConfig } from './account.js';
import {
  MAX_TARGET_BALANCE,
  deletePlanPrompt,
  initialPlanForm,
  linkAccountToForm,
  newPlanPayload,
  planCardView,
  validatePlanForm,
} from './planForm.js';
import { tradesNeededToTarget } from './projection.js';

const VALID = {
  name: ' My plan ',
  startingBalance: '20',
  targetBalance: '20000',
  targetProfitPercent: '10',
  riskPercent: '2',
  tradingAccountId: '',
};

describe('initialPlanForm', () => {
  it('uses the engine defaults', () => {
    expect(initialPlanForm(null)).toEqual({
      name: '',
      startingBalance: '20',
      targetBalance: '20000.00',
      targetProfitPercent: '10',
      riskPercent: '2',
      tradingAccountId: '',
    });
  });

  it('prefills from a simulation and clamps the target', () => {
    expect(initialPlanForm({
      name: 'Sim',
      startingBalance: 50,
      targetBalance: 5000.5,
      targetProfitPercent: 8,
      riskPercent: 1,
    })).toMatchObject({ name: 'Sim', startingBalance: '50', targetBalance: '5000.50', targetProfitPercent: '8', riskPercent: '1' });
    expect(initialPlanForm({ targetBalance: 2e12 }).targetBalance).toBe('999999999999.00');
    expect(MAX_TARGET_BALANCE).toBe(999999999999);
  });
});

describe('validatePlanForm', () => {
  it('returns parsed values for a valid form', () => {
    expect(validatePlanForm(VALID)).toEqual({
      values: {
        name: 'My plan',
        startingBalance: 20,
        targetBalance: 20000,
        targetProfitPercent: 10,
        riskPercent: 2,
        tradingAccountId: null,
      },
    });
  });

  it('reports the first problem with classic wording', () => {
    expect(validatePlanForm({ ...VALID, name: '  ' })).toEqual({ error: 'Enter a plan name' });
    expect(validatePlanForm({ ...VALID, startingBalance: '0' })).toEqual({ error: 'Enter a valid starting capital' });
    expect(validatePlanForm({ ...VALID, startingBalance: '' })).toEqual({ error: 'Enter a valid starting capital' });
    expect(validatePlanForm({ ...VALID, targetBalance: '10' })).toEqual({ error: 'Target must be greater than starting capital' });
    expect(validatePlanForm({ ...VALID, targetBalance: '1e13' })).toEqual({
      error: 'Target balance exceeds maximum database limit ($999.9B)',
    });
    expect(validatePlanForm({ ...VALID, targetProfitPercent: '0' })).toEqual({ error: 'Profit % must be between 0 and 100' });
    expect(validatePlanForm({ ...VALID, targetProfitPercent: '101' })).toEqual({ error: 'Profit % must be between 0 and 100' });
    expect(validatePlanForm({ ...VALID, riskPercent: '0' })).toEqual({ error: 'Risk % must be between 0 and 100' });
  });
});

describe('newPlanPayload', () => {
  it('adds the engine defaults the form does not ask for', () => {
    const { values } = validatePlanForm({ ...VALID, tradingAccountId: 'acc-1' });
    expect(newPlanPayload(values)).toEqual({
      name: 'My plan',
      startingBalance: 20,
      targetBalance: 20000,
      targetProfitPercent: 10,
      riskPercent: 2,
      riskRewardRatio: 3,
      stopLossPips: 20,
      lotSizeMethod: 'fixed_risk_pips',
      pipValuePerLot: 10,
      pointValuePerLot: 1,
      plSource: 'calculated',
      tradingAccountId: 'acc-1',
    });
  });
});

describe('linkAccountToForm', () => {
  const accounts = [{ id: 'a', starting_balance: 500 }, { id: 'b', starting_balance: 0 }];

  it('copies a positive starting balance from the linked account', () => {
    expect(linkAccountToForm(VALID, accounts, 'a')).toMatchObject({ tradingAccountId: 'a', startingBalance: '500' });
  });

  it('keeps the typed balance otherwise', () => {
    expect(linkAccountToForm(VALID, accounts, 'b')).toMatchObject({ tradingAccountId: 'b', startingBalance: '20' });
    expect(linkAccountToForm(VALID, accounts, '')).toMatchObject({ tradingAccountId: '', startingBalance: '20' });
  });
});

describe('planCardView', () => {
  it('describes a plan for its card', () => {
    const plan = {
      name: '12 weeks run',
      startingBalance: 100,
      targetBalance: 1000,
      targetProfitPercent: 10,
      riskPercent: 2,
      tradingAccountId: null,
    };
    expect(planCardView(plan)).toEqual({
      horizonLabel: '12 Weeks Plan',
      start: 100,
      target: 1000,
      winsNeeded: tradesNeededToTarget(accountToConfig(plan)),
      linked: false,
    });
    expect(planCardView({ ...plan, name: 'Run', startingBalance: 0, targetBalance: 0, tradingAccountId: 'x' }))
      .toMatchObject({ horizonLabel: 'Compounding Plan', start: 100, target: 1000, linked: true });
  });
});

describe('deletePlanPrompt', () => {
  it('names the plan', () => {
    expect(deletePlanPrompt({ name: 'Gold' })).toEqual({
      title: 'Delete plan?',
      message: 'Delete “Gold” and all of its compounding trades?',
      confirmLabel: 'Delete',
    });
  });
});
