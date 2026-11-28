import { accountToConfig } from './account.js';
import { tradesNeededToTarget } from './projection.js';
import { DEFAULT_CONFIG } from './types.js';

/** numeric(15,2)-style ceiling enforced by the database. */
export const MAX_TARGET_BALANCE = 999999999999;

/** Form strings for "New compounding plan", optionally prefilled from the simulator. */
export function initialPlanForm(initialData) {
  const rawTarget = initialData?.targetBalance;
  const clampedTarget = rawTarget != null && Number.isFinite(Number(rawTarget))
    ? Math.min(MAX_TARGET_BALANCE, Math.max(0, Number(rawTarget)))
    : DEFAULT_CONFIG.targetBalance;
  return {
    name: initialData?.name || '',
    startingBalance: initialData?.startingBalance ? String(initialData.startingBalance) : String(DEFAULT_CONFIG.startingBalance),
    targetBalance: Number.isFinite(clampedTarget) ? clampedTarget.toFixed(2) : String(DEFAULT_CONFIG.targetBalance),
    targetProfitPercent: initialData?.targetProfitPercent
      ? String(initialData.targetProfitPercent)
      : String(DEFAULT_CONFIG.targetProfitPercent),
    riskPercent: initialData?.riskPercent ? String(initialData.riskPercent) : String(DEFAULT_CONFIG.riskPercent),
    tradingAccountId: '',
  };
}

/** { values } (numbers) or { error } for the first problem, worded as classic. */
export function validatePlanForm(form) {
  const name = String(form.name || '').trim();
  if (!name) return { error: 'Enter a plan name' };
  const startingBalance = Number(form.startingBalance);
  const targetBalance = Number(form.targetBalance);
  const targetProfitPercent = Number(form.targetProfitPercent);
  const riskPercent = Number(form.riskPercent);
  if (!Number.isFinite(startingBalance) || startingBalance <= 0) return { error: 'Enter a valid starting capital' };
  if (!Number.isFinite(targetBalance) || targetBalance <= startingBalance) {
    return { error: 'Target must be greater than starting capital' };
  }
  if (targetBalance > MAX_TARGET_BALANCE) return { error: 'Target balance exceeds maximum database limit ($999.9B)' };
  if (!Number.isFinite(targetProfitPercent) || targetProfitPercent <= 0 || targetProfitPercent > 100) {
    return { error: 'Profit % must be between 0 and 100' };
  }
  if (!Number.isFinite(riskPercent) || riskPercent <= 0 || riskPercent > 100) {
    return { error: 'Risk % must be between 0 and 100' };
  }
  return {
    values: {
      name,
      startingBalance,
      targetBalance,
      targetProfitPercent,
      riskPercent,
      tradingAccountId: form.tradingAccountId || null,
    },
  };
}

/** insertCompoundingAccount payload: the form values plus the engine defaults. */
export function newPlanPayload(values) {
  return {
    name: values.name,
    startingBalance: values.startingBalance,
    targetBalance: values.targetBalance,
    targetProfitPercent: values.targetProfitPercent,
    riskPercent: values.riskPercent,
    riskRewardRatio: DEFAULT_CONFIG.riskRewardRatio,
    stopLossPips: DEFAULT_CONFIG.stopLossPips,
    lotSizeMethod: DEFAULT_CONFIG.lotSizeMethod,
    pipValuePerLot: DEFAULT_CONFIG.pipValuePerLot,
    pointValuePerLot: DEFAULT_CONFIG.pointValuePerLot,
    plSource: 'calculated',
    tradingAccountId: values.tradingAccountId,
  };
}

/** Linking a trading account copies its starting balance when it has a positive one. */
export function linkAccountToForm(form, tradingAccounts, accountId) {
  const linked = (tradingAccounts || []).find((a) => a.id === accountId);
  return {
    ...form,
    tradingAccountId: accountId,
    startingBalance: linked?.starting_balance != null && Number(linked.starting_balance) > 0
      ? String(linked.starting_balance)
      : form.startingBalance,
  };
}

export function planCardView(account) {
  const config = accountToConfig(account);
  return {
    horizonLabel: config.timeHorizon ? `${config.timeHorizon} Weeks Plan` : 'Compounding Plan',
    start: Number(account.startingBalance) || 100,
    target: Number(account.targetBalance) || 1000,
    winsNeeded: tradesNeededToTarget(config),
    linked: Boolean(account.tradingAccountId),
  };
}

export function deletePlanPrompt(account) {
  return {
    title: 'Delete plan?',
    message: `Delete “${account.name}” and all of its compounding trades?`,
    confirmLabel: 'Delete',
  };
}
