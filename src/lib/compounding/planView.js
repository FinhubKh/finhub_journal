/**
 * One compounding plan: tabs, headline, metric tiles, progress and chart series.
 * Shared by classic (CompoundingAccountView and its panels) and v2 (src/v2/pages/compound/Plan*).
 * Metric tones are 'positive' | 'negative' | 'neutral'; each UI maps them to its own colours.
 */
import {
  buildDailyProfit,
  buildDrawdownSeries,
  buildEquityCurve,
  buildMonthlyProfit,
  buildWinLossDistribution,
} from './analytics.js';
import { computeTradePreview, getCurrentBalance } from './calculations.js';
import { formatMoney } from './formatMoney.js';
import { generateMilestones, getNextMilestone } from './milestones.js';

export const PLAN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'plan', label: 'Trading plan' },
  { id: 'pnl', label: 'P&L' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'settings', label: 'Settings' },
];

export const DEFAULT_PLAN_TAB = 'plan';

/** "Clear trades" confirm. Destructive: it deletes the whole log. */
export const CLEAR_TRADES_PROMPT = {
  title: 'Clear all trades?',
  message: 'This removes the compounding log for this plan. The plan settings stay.',
  confirmLabel: 'Clear trades',
  destructive: true,
};

/**
 * The next trade's risk / target / lot. Its step is the number of logged trades + 1, as in
 * rebuildTradeChain, so a tiered plan previews the tier the next trade will really use.
 */
export function nextTradePreview(config, trades) {
  return computeTradePreview(getCurrentBalance(config, trades), config, trades.length + 1);
}

/** "$20.00 → $20,000.00" */
export function planHeadline(config) {
  return `${formatMoney(config.startingBalance)} → ${formatMoney(config.targetBalance)}`;
}

export function streakLabel(stats) {
  if (stats.currentStreakType === 'win') return `${stats.currentStreak}W streak`;
  if (stats.currentStreakType === 'loss') return `${stats.currentStreak}L streak`;
  return 'No streak';
}

/** Sign of a P&L amount: 'positive' | 'negative' | 'neutral' (zero, missing or not a number). */
export function pnlSign(amount) {
  if (amount == null || Number.isNaN(Number(amount))) return 'neutral';
  const n = Number(amount);
  if (n > 0) return 'positive';
  if (n < 0) return 'negative';
  return 'neutral';
}

const signTone = (n) => (n >= 0 ? 'positive' : 'negative');

/** Overview "Summary" tiles. */
export function summaryMetrics(stats) {
  return [
    { label: 'Current balance', value: formatMoney(stats.currentBalance), tone: 'neutral' },
    { label: 'Target balance', value: formatMoney(stats.targetBalance), tone: 'neutral' },
    { label: 'Remaining', value: formatMoney(stats.remainingAmount), tone: 'neutral' },
    { label: 'Net profit', value: formatMoney(stats.netProfit), tone: signTone(stats.netProfit) },
    {
      label: 'Win rate',
      value: `${stats.winRate.toFixed(1)}%`,
      tone: stats.winRate >= 50 ? 'positive' : stats.totalTrades ? 'negative' : 'neutral',
    },
    { label: 'Wins / losses', value: `${stats.winningTrades} / ${stats.losingTrades}`, tone: 'neutral' },
  ];
}

/** Overview "Risk & streaks" tiles. */
export function riskMetrics(stats) {
  return [
    { label: 'Total trades', value: String(stats.totalTrades), tone: 'neutral' },
    { label: 'Current streak', value: streakLabel(stats), tone: 'neutral' },
    { label: 'Best win streak', value: String(stats.bestWinStreak), tone: 'positive' },
    {
      label: 'Largest drawdown',
      value: `${formatMoney(stats.largestDrawdown)} (${stats.largestDrawdownPercent.toFixed(1)}%)`,
      tone: 'negative',
    },
  ];
}

/** Analytics "Key metrics" tiles. */
export function keyMetrics(stats) {
  return [
    { label: 'Avg win', value: formatMoney(stats.averageWin), tone: 'positive' },
    { label: 'Avg loss', value: formatMoney(stats.averageLoss), tone: 'negative' },
    {
      label: 'Profit factor',
      value: stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2),
      tone: 'neutral',
    },
    { label: 'Expected value', value: formatMoney(stats.expectedValue), tone: 'neutral' },
  ];
}

/** The milestone after the current balance, or null. */
export function nextMilestoneFor(startingBalance, targetBalance, currentBalance) {
  return getNextMilestone(generateMilestones(startingBalance, targetBalance), currentBalance);
}

function seriesFrom(points, labelKey, valueKey) {
  return {
    labels: points.map((p) => p[labelKey]),
    values: points.map((p) => p[valueKey]),
  };
}

/** Analytics chart series ({ labels, values }) and the win / loss counts. */
export function analyticsSeries(startingBalance, trades) {
  return {
    equity: seriesFrom(buildEquityCurve(startingBalance, trades), 'label', 'balance'),
    drawdown: seriesFrom(buildDrawdownSeries(startingBalance, trades), 'label', 'drawdown'),
    daily: seriesFrom(buildDailyProfit(trades), 'period', 'profit'),
    monthly: seriesFrom(buildMonthlyProfit(trades), 'period', 'profit'),
    distribution: buildWinLossDistribution(trades),
  };
}

/** The four analytics charts, in order, with their empty-state copy. */
export const ANALYTICS_CHARTS = [
  { key: 'equity', title: 'Balance growth / equity', emptyMessage: 'Log wins and losses on the plan to plot equity.' },
  { key: 'drawdown', title: 'Drawdown', emptyMessage: 'No drawdown data yet.' },
  { key: 'daily', title: 'Daily profit', emptyMessage: 'No daily P&L yet.' },
  { key: 'monthly', title: 'Monthly profit', emptyMessage: 'No monthly P&L yet.' },
];
