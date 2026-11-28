import { describe, expect, it } from 'vitest';
import {
  CENTRAL_BANKS,
  MACRO_CURRENCIES,
  asOfLabel,
  buildMacroCards,
  formatIndicatorValue,
  historyAlt,
  historyChart,
  historyRows,
  periodLabel,
  previousPoint,
  rowLabel,
  seriesFor,
  seriesNote,
  sourceLabel,
  sparkAlt,
  sparklinePoints,
  summariseIndicator,
  trendOf,
  trendText,
} from './macro.js';

const row = (currency, indicator, period, value, source = 'fred:X') => ({ currency, indicator, period, value, source });

describe('formatIndicatorValue', () => {
  it('uses two decimals for policy rates and one elsewhere', () => {
    expect(formatIndicatorValue('policy_rate', 3.75)).toBe('3.75%');
    expect(formatIndicatorValue('cpi_yoy', '3.0461')).toBe('3.0%');
    expect(formatIndicatorValue('gdp_qoq', -0.02383)).toBe('0.0%');
    expect(formatIndicatorValue('gdp_qoq', -0.25)).toBe('-0.3%');
    expect(formatIndicatorValue('unemployment', null)).toBe('—');
    expect(formatIndicatorValue('unemployment', 'n/a')).toBe('—');
  });
});

describe('seriesFor', () => {
  it('picks one pair, sorts by period and reads numeric strings', () => {
    const rows = [
      row('USD', 'cpi_yoy', '2026-10-01', '3.1'),
      row('USD', 'cpi_yoy', '2026-09-01', 2.9),
      row('EUR', 'cpi_yoy', '2026-10-01', 2.1),
      row('USD', 'unemployment', '2026-10-01', 4.1),
    ];
    expect(seriesFor(rows, 'USD', 'cpi_yoy')).toEqual([
      { period: '2026-09-01', value: 2.9, source: 'fred:X' },
      { period: '2026-10-01', value: 3.1, source: 'fred:X' },
    ]);
  });

  it('skips rows without a value instead of reading them as 0', () => {
    const rows = [
      row('USD', 'cpi_yoy', '2026-08-01', null),
      row('USD', 'cpi_yoy', '2026-09-01', ''),
      row('USD', 'cpi_yoy', '2026-10-01', 0),
      row('USD', 'cpi_yoy', '2026-11-01', undefined),
    ];
    expect(seriesFor(rows, 'USD', 'cpi_yoy')).toEqual([{ period: '2026-10-01', value: 0, source: 'fred:X' }]);
  });

  it('keeps one point per period (the last row), so a duplicate never reads as "unchanged"', () => {
    const rows = [
      row('USD', 'cpi_yoy', '2026-09-01', 2.9),
      row('USD', 'cpi_yoy', '2026-10-01T00:00:00', 3.0, 'fred:OLD'),
      row('USD', 'cpi_yoy', '2026-10-01', 3.1),
    ];
    const s = seriesFor(rows, 'USD', 'cpi_yoy');
    expect(s).toEqual([
      { period: '2026-09-01', value: 2.9, source: 'fred:X' },
      { period: '2026-10-01', value: 3.1, source: 'fred:X' },
    ]);
    expect(summariseIndicator(s, 'USD', 'cpi_yoy')).toMatchObject({ trend: 'up', previousText: '2.9%' });
  });
});

describe('trend', () => {
  it('compares latest with previous', () => {
    expect(trendOf(4, 3.75)).toBe('up');
    expect(trendOf(3.5, 3.75)).toBe('down');
    expect(trendOf(3.75, 3.75)).toBe('flat');
    expect(trendText('flat')).toBe('unchanged');
    expect(trendText('up')).toBe('up');
  });

  it('has no trend when there is nothing to compare with', () => {
    expect(trendOf(3.75, null)).toBeNull();
    expect(trendOf(3.75, undefined)).toBeNull();
    expect(trendText(null)).toBeNull();
    const single = summariseIndicator([{ period: '2026-10-01', value: 4.1, source: 'fred:UNRATE' }], 'USD', 'unemployment');
    expect(single).toMatchObject({ trend: null, previousText: null, latestText: '4.1%' });
  });

  it('compares a policy rate with its last different level', () => {
    const s = [
      { period: '2026-08-01', value: 4.5 },
      { period: '2026-09-01', value: 4.25 },
      { period: '2026-10-01', value: 4 },
      { period: '2026-11-01', value: 4 },
    ];
    expect(previousPoint(s, 'policy_rate').value).toBe(4.25);
    expect(previousPoint(s, 'cpi_yoy').value).toBe(4);
    expect(previousPoint(s.slice(0, 1), 'cpi_yoy')).toBeNull();
    expect(previousPoint([{ period: '2026-10-01', value: 4 }, { period: '2026-11-01', value: 4 }], 'policy_rate').value).toBe(4);
  });
});

describe('period labels', () => {
  it('labels months, quarters and calendar releases', () => {
    expect(periodLabel({ period: '2026-10-01', source: 'fred:CPIAUCSL' }, 'USD', 'cpi_yoy')).toBe('Oct 2026');
    expect(periodLabel({ period: '2026-11-01', source: 'bis:D.JP' }, 'JPY', 'policy_rate')).toBe('Nov 2026');
    expect(periodLabel({ period: '2026-07-01', source: 'fred:GDPC1' }, 'USD', 'gdp_qoq')).toBe('Q3 2026');
    expect(periodLabel({ period: '2026-04-01', source: 'fred:LRHUTTTTCHQ156S' }, 'CHF', 'unemployment')).toBe('Q2 2026');
    expect(periodLabel({ period: '2026-11-05', source: 'calendar:Official Bank Rate' }, 'GBP', 'policy_rate')).toBe('5 Nov 2026');
    expect(asOfLabel({ period: '2026-10-01', source: 'fred:UNRATE' }, 'USD', 'unemployment')).toBe('as of Oct 2026');
    expect(asOfLabel({ period: '2026-11-05', source: 'calendar:CPI y/y' }, 'GBP', 'cpi_yoy')).toBe('released 5 Nov 2026');
  });

  it('names sources', () => {
    expect(sourceLabel('fred:UNRATE')).toBe('FRED series UNRATE');
    expect(sourceLabel('bis:D.XM')).toBe('BIS policy rate D.XM');
    expect(sourceLabel('calendar:CPI y/y')).toBe('Forex Factory calendar: CPI y/y');
  });
});

describe('summariseIndicator', () => {
  it('summarises a series', () => {
    const s = seriesFor([
      row('USD', 'unemployment', '2026-09-01', 4.2, 'fred:UNRATE'),
      row('USD', 'unemployment', '2026-10-01', 4.1, 'fred:UNRATE'),
    ], 'USD', 'unemployment');
    expect(summariseIndicator(s, 'USD', 'unemployment')).toEqual({
      latest: 4.1,
      latestText: '4.1%',
      previousText: '4.2%',
      trend: 'down',
      asOf: 'as of Oct 2026',
      spark: [4.2, 4.1],
      fromCalendar: false,
    });
  });

  it('keeps the newest 24 points, in period order, for the sparkline and flags calendar values', () => {
    // 30 monthly releases, Jan 2024 to Jun 2026; value = month number (0..29). Rows arrive
    // newest first with odd and even months interleaved, i.e. not in period order.
    const monthly = Array.from({ length: 30 }, (_, i) => {
      const period = `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-15`;
      return row('GBP', 'cpi_yoy', period, i, 'calendar:CPI y/y');
    });
    const shuffled = [...monthly.filter((_, i) => i % 2 === 1).reverse(), ...monthly.filter((_, i) => i % 2 === 0)];
    expect(shuffled.map((r) => r.value).slice(0, 3)).toEqual([29, 27, 25]);
    const summary = summariseIndicator(seriesFor(shuffled, 'GBP', 'cpi_yoy'), 'GBP', 'cpi_yoy');
    expect(summary.spark).toEqual(Array.from({ length: 24 }, (_, i) => i + 6));
    expect(summary.latest).toBe(29);
    expect(summary.fromCalendar).toBe(true);
  });

  it('is null without data', () => {
    expect(summariseIndicator([], 'USD', 'cpi_yoy')).toBeNull();
  });
});

describe('buildMacroCards', () => {
  it('labels rows and notes what a source measures', () => {
    expect(rowLabel('EUR', 'policy_rate')).toBe('Deposit rate');
    expect(rowLabel('USD', 'policy_rate')).toBe('Policy rate');
    expect(rowLabel('CHF', 'gdp_qoq')).toBe('GDP q/q');
    expect(seriesNote('CHF', 'cpi_yoy')).toBe('HICP (Eurostat), not the national CPI');
    expect(seriesNote('GBP', 'cpi_yoy')).toBeNull();
    const cards = buildMacroCards([]);
    expect(cards[1].rows[0].label).toBe('Deposit rate');
    expect(cards[6].notes).toEqual(['CPI y/y: HICP (Eurostat), not the national CPI', 'Unemployment: ILO rate, quarterly']);
    expect(cards[2].notes).toEqual([]);
    expect(historyAlt([{ period: '2026-11-01', value: 2.5, source: 'bis:D.XM' }], 'EUR', 'policy_rate'))
      .toBe('EUR Deposit rate from Nov 2026 to Nov 2026: latest 2.50%, lowest 2.50%, highest 2.50%.');
  });

  it('builds eight cards of four rows in fixed order', () => {
    const cards = buildMacroCards([row('JPY', 'unemployment', '2026-09-01', 2.4, 'fred:LRHUTTTTJPM156S')]);
    expect(cards.map((c) => c.code)).toEqual(MACRO_CURRENCIES);
    expect(cards[0]).toMatchObject({ code: 'USD', bank: 'Federal Reserve' });
    expect(cards[0].rows.map((r) => r.label)).toEqual(['Policy rate', 'CPI y/y', 'GDP q/q', 'Unemployment']);
    expect(cards[3].rows[3].summary.latestText).toBe('2.4%');
    expect(cards[3].rows[0].summary).toBeNull();
    expect(Object.keys(CENTRAL_BANKS)).toEqual(MACRO_CURRENCIES);
  });
});

describe('sparkline', () => {
  it('scales values into the box', () => {
    expect(sparklinePoints([1, 3, 2], 80, 24)).toBe('2,22 40,2 78,12');
    expect(sparklinePoints([2, 2], 80, 24)).toBe('2,12 78,12');
    expect(sparklinePoints([5], 80, 24)).toBe('2,12 78,12');
    expect(sparklinePoints([], 80, 24)).toBe('');
  });

  it('has a text alternative', () => {
    expect(sparkAlt([4.25, 4], 'policy_rate')).toBe('Last 2 readings, from 4.25% to 4.00%');
    expect(sparkAlt([], 'policy_rate')).toBe('No history');
  });
});

describe('history', () => {
  const s = [
    { period: '2026-07-01', value: 0.4, source: 'fred:GDPC1' },
    { period: '2026-10-01', value: 0.9, source: 'fred:GDPC1' },
  ];

  it('lists rows newest first', () => {
    expect(historyRows(s, 'USD', 'gdp_qoq')).toEqual([
      { period: '2026-10-01', label: 'Q4 2026', value: '0.9%' },
      { period: '2026-07-01', label: 'Q3 2026', value: '0.4%' },
    ]);
  });

  it('gives chart data and a text alternative', () => {
    expect(historyChart(s, 'USD', 'gdp_qoq')).toEqual({ labels: ['Q3 2026', 'Q4 2026'], values: [0.4, 0.9] });
    expect(historyAlt(s, 'USD', 'gdp_qoq')).toBe('USD GDP q/q from Q3 2026 to Q4 2026: latest 0.9%, lowest 0.4%, highest 0.9%.');
    expect(historyAlt([], 'USD', 'gdp_qoq')).toBe('USD GDP q/q: no data');
  });
});
