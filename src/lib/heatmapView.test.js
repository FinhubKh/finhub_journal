import { describe, expect, it } from 'vitest';
import { fmtPnlStrict } from './format.js';
import { compactPnl, heatCellLabel, heatLevel, heatTone, heatmapSummary, heatmapYears } from './heatmapView.js';

const DAILY = [
  { date: '2023-12-05', pnl: 40, trades: 2, wins: 1 },
  { date: '2024-01-03', pnl: 120, trades: 3, wins: 2 },
  { date: '2024-01-10', pnl: -20, trades: 1, wins: 0 },
  { date: '2024-03-01', pnl: -75, trades: 2, wins: 0 },
  { date: '2024-04-02', pnl: 0, trades: 1, wins: 0 },
];

describe('heatTone', () => {
  it('maps activity and sign to a tone', () => {
    expect(heatTone(0, false)).toBe('none');
    expect(heatTone(5, true)).toBe('good');
    expect(heatTone(-1, true)).toBe('bad');
    expect(heatTone(0, true)).toBe('flat');
  });
});

describe('compactPnl', () => {
  it('abbreviates thousands and keeps small values exact', () => {
    expect(compactPnl(1500, 'usd')).toBe('+1.5k');
    expect(compactPnl(10000, 'usd')).toBe('+10k');
    expect(compactPnl(-12345, 'usd')).toBe('−12k');
    expect(compactPnl(250, 'usd')).toBe(fmtPnlStrict(250, 'usd'));
  });
});

describe('heatmapYears', () => {
  it('returns nothing without data', () => {
    expect(heatmapYears([])).toEqual([]);
    expect(heatmapYears(undefined)).toEqual([]);
  });

  it('builds newest-first years of 12 months with totals', () => {
    const years = heatmapYears(DAILY);
    expect(years.map((y) => y.year)).toEqual([2024, 2023]);

    const y2024 = years[0];
    expect(y2024.months).toHaveLength(12);
    expect(y2024.months[0]).toMatchObject({ month: 1, label: 'Jan', pnl: 100, trades: 4, hasActivity: true, tone: 'good' });
    expect(y2024.months[1]).toMatchObject({ month: 2, hasActivity: false, tone: 'none' });
    expect(y2024.months[2]).toMatchObject({ pnl: -75, tone: 'bad' });
    expect(y2024.months[3]).toMatchObject({ pnl: 0, trades: 1, hasActivity: true, tone: 'flat' });
    expect(y2024).toMatchObject({ pnl: 25, trades: 7, winRate: 29, tone: 'good' });

    expect(years[1]).toMatchObject({ year: 2023, pnl: 40, winRate: 50 });
    expect(years[1].months[11]).toMatchObject({ month: 12, pnl: 40, tone: 'good' });
  });
});

describe('heatCellLabel', () => {
  it('describes a month for tooltips', () => {
    expect(heatCellLabel({ label: 'Jan', pnl: 100, trades: 4, hasActivity: true }, 2024, 'usd'))
      .toBe(`Jan 2024: ${fmtPnlStrict(100, 'usd')} · 4 trades`);
    expect(heatCellLabel({ label: 'Feb', pnl: 0, trades: 0, hasActivity: false }, 2024, 'usd'))
      .toBe('Feb 2024: no trades');
  });
});

describe('heatLevel & heatmapSummary', () => {
  it('scales PnL magnitude into 0..4 intensity buckets', () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(10, 100)).toBe(1);
    expect(heatLevel(35, 100)).toBe(2);
    expect(heatLevel(-65, 100)).toBe(3);
    expect(heatLevel(-100, 100)).toBe(4);
  });

  it('summarises active, green, red, best and worst months across years', () => {
    const years = heatmapYears(DAILY);
    expect(years[0].months[0].level).toBe(4); // Jan 2024 (+100) is peak magnitude
    expect(years[0].months[1].level).toBe(0); // Feb 2024 inactive
    const s = heatmapSummary(years);
    expect(s).toMatchObject({
      activeMonths: 4,
      greenMonths: 2,
      redMonths: 1,
      flatMonths: 1,
      totalPnl: 65,
      totalTrades: 9,
      bestMonth: { year: 2024, month: 1, label: 'Jan', pnl: 100, trades: 4 },
      worstMonth: { year: 2024, month: 3, label: 'Mar', pnl: -75, trades: 2 },
    });
    expect(s.avgMonthPnl).toBeCloseTo(16.25);
  });
});
