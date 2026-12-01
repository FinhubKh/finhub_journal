import { describe, expect, it } from 'vitest';
import { buildStrategyCompareChart, formatCompareDayLabels } from './strategyEquityCompare';

describe('formatCompareDayLabels', () => {
  it('adds year when the range crosses years', () => {
    const labels = formatCompareDayLabels(['2024-03-09', '2025-01-21']);
    expect(labels[0]).toMatch(/Mar/);
    expect(labels[1]).toMatch(/Jan/);
    expect(labels.some((l) => /\d{2}$/.test(l) || /20\d{2}/.test(l))).toBe(true);
  });
});

describe('buildStrategyCompareChart', () => {
  it('builds aligned cumulative USD series for uploaded strategies', () => {
    const rows = [
      {
        id: 'a',
        name: 'Alpha',
        currency: 'usd',
        range_from: '2026-01-01',
        range_to: '2026-01-03',
        trade_count: 2,
      },
      {
        id: 'b',
        name: 'Beta',
        currency: 'cent',
        range_from: '2026-01-02',
        range_to: '2026-01-03',
        trade_count: 1,
      },
      {
        id: 'c',
        name: 'Empty',
        currency: 'usd',
        range_from: null,
        range_to: null,
        trade_count: 0,
      },
    ];
    const dailyById = {
      a: [
        { date: '2026-01-01', pnl_usd: 10 },
        { date: '2026-01-03', pnl_usd: -4 },
      ],
      b: [{ date: '2026-01-02', pnl_usd: 200 }],
    };

    const chart = buildStrategyCompareChart(rows, dailyById);
    expect(chart.strategyCount).toBe(2);
    expect(chart.dayCount).toBe(3);
    expect(chart.series.map((s) => s.name)).toEqual(['Alpha', 'Beta']);
    // Alpha: 10, then carry 10, then 6
    expect(chart.series[0].values).toEqual([10, 10, 6]);
    // Beta cent 200 → $2 on day 2, carry forward
    expect(chart.series[1].values).toEqual([0, 2, 2]);
  });
});
