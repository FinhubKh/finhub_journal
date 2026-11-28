/**
 * A plan's auto-saving Settings form: fields, change detection and the update payload.
 * Shared by classic (SettingsPanel) and v2 (PlanSettings) through usePlanSettings.
 */
import { LOT_SIZE_METHODS } from './types.js';

/** Edits are saved this long after the last change. */
export const SETTINGS_SAVE_DELAY = 700;

/** The form's sections. `options` marks a select; everything else is a number input. */
export const SETTINGS_SECTIONS = [
  {
    title: 'Capital & targets',
    fields: [
      { key: 'startingBalance', label: 'Starting balance', step: '0.01' },
      { key: 'targetBalance', label: 'Target balance', step: '0.01' },
      { key: 'targetProfitPercent', label: 'Profit target per trade (%)', step: '0.01' },
      { key: 'riskPercent', label: 'Risk per losing trade (%)', step: '0.01' },
    ],
  },
  {
    title: 'Lot sizing',
    fields: [
      { key: 'riskRewardRatio', label: 'Risk : reward ratio (1 : x)', step: '0.1', min: '0.1' },
      { key: 'lotSizeMethod', label: 'Lot size method', options: LOT_SIZE_METHODS },
      { key: 'stopLossPips', label: 'Stop loss (pips)', step: '0.1' },
      { key: 'stopLossPoints', label: 'Stop loss (points)', step: '0.1' },
      { key: 'pipValuePerLot', label: 'Pip value / lot ($)', step: '0.01' },
      { key: 'pointValuePerLot', label: 'Point value / lot ($)', step: '0.01' },
    ],
  },
];

function parseFinite(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const blank = (v) => v == null || v === '';

/** Comparable string of the saved settings, from a config, a form (strings) or a payload. */
export function settingsSnapshot(config) {
  return JSON.stringify({
    startingBalance: Number(config.startingBalance),
    targetBalance: Number(config.targetBalance),
    targetProfitPercent: Number(config.targetProfitPercent),
    riskPercent: Number(config.riskPercent),
    riskRewardRatio: Number(config.riskRewardRatio),
    stopLossPips: blank(config.stopLossPips) ? null : Number(config.stopLossPips),
    stopLossPoints: blank(config.stopLossPoints) ? null : Number(config.stopLossPoints),
    lotSizeMethod: config.lotSizeMethod,
    pipValuePerLot: Number(config.pipValuePerLot),
    pointValuePerLot: Number(config.pointValuePerLot),
  });
}

/** updateAccount payload. Unparseable numbers fall back to the stored account values. */
export function settingsPayload(form, account) {
  return {
    startingBalance: parseFinite(form.startingBalance, account.startingBalance),
    targetBalance: parseFinite(form.targetBalance, account.targetBalance),
    targetProfitPercent: parseFinite(form.targetProfitPercent, account.targetProfitPercent),
    riskPercent: parseFinite(form.riskPercent, account.riskPercent ?? 2),
    riskRewardRatio: parseFinite(form.riskRewardRatio, account.riskRewardRatio ?? 3),
    stopLossPips: blank(form.stopLossPips) ? null : parseFinite(form.stopLossPips, null),
    stopLossPoints: blank(form.stopLossPoints) ? null : parseFinite(form.stopLossPoints, null),
    lotSizeMethod: form.lotSizeMethod,
    pipValuePerLot: parseFinite(form.pipValuePerLot, 10),
    pointValuePerLot: parseFinite(form.pointValuePerLot, 1),
  };
}

/**
 * The snapshot to treat as saved after the save of `sent` failed. If no newer save went out
 * (`current` is still `sent`), it is what is actually stored: a failed save leaves the stored
 * settings, `stored`, unchanged. Otherwise the newer save's snapshot stays.
 */
export function snapshotAfterFailedSave({ current, sent, stored }) {
  return current === sent ? stored : current;
}

/** The CSV download name. */
export function exportFileName(account) {
  return `${account.name || 'compounding'}-trades.csv`;
}
