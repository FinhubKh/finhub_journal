import { describe, expect, it } from 'vitest';
import { computeStats, rebuildTradeChain } from './calculations.js';
import { buildSpreadsheetRows } from './projection.js';
import {
  ANALYTICS_CHARTS,
  CLEAR_TRADES_PROMPT,
  DEFAULT_PLAN_TAB,
  PLAN_TABS,
  analyticsSeries,
  keyMetrics,
  nextMilestoneFor,
  nextTradePreview,
  planHeadline,
  pnlSign,
  riskMetrics,
  streakLabel,
  summaryMetrics,
} from './planView.js';

const CFG = {
  startingBalance: 100,
  targetBalance: 200,
  targetProfitPercent: 10,
  riskPercent: 5,
  riskRewardRatio: 2,
  stopLossPips: 10,
  lotSizeMethod: 'fixed_risk_pips',
  pipValuePerLot: 10,
  pointValuePerLot: 1,
};
const TIERED = { ...CFG, targetProfitPercent: 60, riskPercent: 10, targetBalance: 1000 };
const chain = (cfg, ...results) => rebuildTradeChain(cfg, results.map((result, i) => ({ id: `t${i}`, result, date: '2026-11-02' })));

describe('tabs and prompts', () => {
  it('lists the plan tabs; the sheet opens first', () => {
    expect(PLAN_TABS.map((t) => t.label)).toEqual(['Overview', 'Trading plan', 'P&L', 'Analytics', 'Settings']);
    expect(DEFAULT_PLAN_TAB).toBe('plan');
    expect(CLEAR_TRADES_PROMPT).toMatchObject({ title: 'Clear all trades?', confirmLabel: 'Clear trades', destructive: true });
    expect(ANALYTICS_CHARTS.map((c) => c.key)).toEqual(['equity', 'drawdown', 'daily', 'monthly']);
  });
});

describe('nextTradePreview', () => {
  it('previews from the current balance', () => {
    expect(nextTradePreview(CFG, chain(CFG, 'win'))).toMatchObject({ riskAmount: 5.5, targetProfit: 11 });
  });

  it('uses the tier of the next step', () => {
    const four = chain(TIERED, 'loss', 'loss', 'loss', 'loss');
    const balance = four[3].balanceAfter;
    expect(nextTradePreview(TIERED, four)).toMatchObject({ riskPercent: 5, targetProfitPercent: 30 });
    expect(nextTradePreview(TIERED, four).riskAmount).toBe(Math.round(balance * 5) / 100);
    expect(nextTradePreview(TIERED, [])).toMatchObject({ riskAmount: 10, targetProfit: 60 });
  });

  it('matches the sheet\'s Next row and the trade it becomes', () => {
    for (const n of [0, 4, 6]) {
      const raw = Array.from({ length: n }, (_, i) => ({ id: `t${i}`, result: i % 3 ? 'loss' : 'win', date: '2026-11-02' }));
      const trades = rebuildTradeChain(TIERED, raw);
      const preview = nextTradePreview(TIERED, trades);
      const current = buildSpreadsheetRows(TIERED, trades).find((r) => r.status === 'current');
      expect(preview.targetProfit).toBe(current.profitNeeded);
      expect(preview.riskAmount).toBe(current.riskAmount);
      const logged = rebuildTradeChain(TIERED, [...raw, { id: 'next', result: 'win', date: '2026-11-03' }]);
      expect(logged.at(-1).actualPL).toBe(preview.targetProfit);
    }
  });
});

describe('headline and streak', () => {
  it('formats the range and the streak', () => {
    expect(planHeadline(CFG)).toBe('$100.00 → $200.00');
    expect(streakLabel({ currentStreakType: 'win', currentStreak: 3 })).toBe('3W streak');
    expect(streakLabel({ currentStreakType: 'loss', currentStreak: 2 })).toBe('2L streak');
    expect(streakLabel({ currentStreakType: 'none', currentStreak: 0 })).toBe('No streak');
  });
});

describe('pnlSign', () => {
  it('reads the sign of an amount', () => {
    expect(pnlSign(3)).toBe('positive');
    expect(pnlSign(-0.01)).toBe('negative');
    expect(pnlSign(0)).toBe('neutral');
    expect(pnlSign(null)).toBe('neutral');
    expect(pnlSign('abc')).toBe('neutral');
  });
});

describe('metric tiles', () => {
  const stats = computeStats(CFG, chain(CFG, 'win', 'loss', 'breakeven'));

  it('builds the overview summary', () => {
    expect(summaryMetrics(stats)).toEqual([
      { label: 'Current balance', value: '$104.50', tone: 'neutral' },
      { label: 'Target balance', value: '$200.00', tone: 'neutral' },
      { label: 'Remaining', value: '$95.50', tone: 'neutral' },
      { label: 'Net profit', value: '$4.50', tone: 'positive' },
      { label: 'Win rate', value: '33.3%', tone: 'negative' },
      { label: 'Wins / losses', value: '1 / 1', tone: 'neutral' },
    ]);
    expect(summaryMetrics(computeStats(CFG, [])).find((m) => m.label === 'Win rate').tone).toBe('neutral');
  });

  it('builds risk & streaks and the key metrics', () => {
    expect(riskMetrics(stats)).toEqual([
      { label: 'Total trades', value: '3', tone: 'neutral' },
      { label: 'Current streak', value: 'No streak', tone: 'neutral' },
      { label: 'Best win streak', value: '1', tone: 'positive' },
      { label: 'Largest drawdown', value: '$5.50 (5.0%)', tone: 'negative' },
    ]);
    expect(keyMetrics(stats).map((m) => m.value)).toEqual(['$10.00', '$5.50', '1.82', '-$0.33']);
    expect(keyMetrics(computeStats(CFG, chain(CFG, 'win')))[2].value).toBe('∞');
  });
});

describe('nextMilestoneFor', () => {
  it('finds the milestone after the balance', () => {
    expect(nextMilestoneFor(20, 1000, 120)).toBe(125);
    expect(nextMilestoneFor(20, 1000, 1000)).toBeNull();
  });
});

describe('analyticsSeries', () => {
  it('splits the analytics points into labels and values', () => {
    const s = analyticsSeries(100, chain(CFG, 'win', 'loss'));
    expect(s.equity).toEqual({ labels: ['Start', '#1', '#2'], values: [100, 110, 104.5] });
    expect(s.drawdown).toEqual({ labels: ['Start', '#1', '#2'], values: [0, 0, 5.5] });
    expect(s.daily).toEqual({ labels: ['2026-11-02'], values: [4.5] });
    expect(s.monthly).toEqual({ labels: ['2026-11'], values: [4.5] });
    expect(s.distribution.map((d) => d.value)).toEqual([1, 1, 0]);
  });
});
