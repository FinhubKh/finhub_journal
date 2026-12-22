import { describe, expect, it } from 'vitest';
import {
  atrMultiples,
  barDateInTimezone,
  buildAtrMiniMonth,
  buildAtrMonthWeeks,
  computeAtrExhaustion,
  computeAtrLotSize,
  computeDailyAtrSeries,
  contractSpecForPair,
  percentileRank,
  summarizeAtrByWeekday,
  summarizeAtrPeriod,
  summarizeAverageMoves,
  volatilityRegime,
} from './atr.js';
import {
  availableUnitsForPair,
  defaultUnitForPair,
  filterPresetPairs,
  formatAtrValue,
  formatPips,
  inferPairMeta,
  normalizePairInput,
} from './pairs.js';

function makeDailyBars(specs, startDate = '2026-05-01') {
  const [y, m, d] = startDate.split('-').map(Number);
  const startMs = Date.UTC(y, m - 1, d, 12, 0, 0);
  return specs.map((s, i) => ({
    timestamp: startMs + i * 86_400_000,
    open: s.o,
    high: s.h,
    low: s.l,
    close: s.c,
    volume: 100,
  }));
}

describe('pairs catalog and inference', () => {
  it('normalizes preset, slash-separated, and crypto inputs', () => {
    expect(normalizePairInput('xau/usd')).toBe('XAUUSD');
    expect(normalizePairInput('eur_jpy')).toBe('EURJPY');
    expect(normalizePairInput('btcusdt')).toBe('BTCUSD');
    expect(normalizePairInput('usd/khr')).toBe('USDKHR');
    expect(normalizePairInput('  NVDA  ')).toBe('NVDA');
  });

  it('infers pip metadata for custom forex crosses, JPY pairs, and crypto', () => {
    const gbpnzd = inferPairMeta('GBPNZD');
    expect(gbpnzd.pipSize).toBe(0.0001);
    expect(gbpnzd.defaultUnit).toBe('pips');
    expect(gbpnzd.supportsPips).toBe(true);

    const eurjpy = inferPairMeta('EURJPY');
    expect(eurjpy.pipSize).toBe(0.01);
    expect(eurjpy.decimals).toBe(3);

    const customFx = inferPairMeta('EURTRY', { bars: [{ close: 36.2 }], yahoo: 'EURTRY=X' });
    expect(customFx.group).toBe('Forex');
    expect(customFx.supportsPips).toBe(true);

    const customCrypto = inferPairMeta('PEPEUSDT', { bars: [{ close: 0.000012 }], yahoo: 'PEPE-USD' });
    expect(customCrypto.group).toBe('Crypto');
    expect(customCrypto.tradesWeekends).toBe(true);
    expect(defaultUnitForPair(customCrypto)).toBe('price');
    expect(availableUnitsForPair(customCrypto).map((u) => u.id)).toEqual(['price', 'pct']);
  });

  it('formats pips, price, and percent values cleanly', () => {
    const eurusd = inferPairMeta('EURUSD');
    const xauusd = inferPairMeta('XAUUSD');
    const usdjpy = inferPairMeta('USDJPY');

    expect(formatPips(0.00684, eurusd)).toBe('68.4 pips');
    expect(formatPips(0.00684, eurusd, { compact: true })).toBe('68.4p');
    expect(formatPips(1.425, usdjpy, { compact: true })).toBe('143p');
    expect(formatAtrValue(42.5, { unit: 'price', meta: xauusd })).toBe('$42.50');
    expect(formatAtrValue(42.5, { unit: 'pips', meta: xauusd, compact: true })).toBe('425p');
    expect(formatAtrValue(42.5, { unit: 'pct', meta: xauusd, pctValue: 1.152 })).toBe('1.15%');
  });

  it('filters preset pairs by symbol, formatted label, name, and category', () => {
    expect(filterPresetPairs('gold').some((p) => p.id === 'XAUUSD')).toBe(true);
    expect(filterPresetPairs('eur/jpy').some((p) => p.id === 'EURJPY')).toBe(true);
    expect(filterPresetPairs('', 'Crypto').every((p) => p.group === 'Crypto')).toBe(true);
  });
});

describe('barDateInTimezone', () => {
  it('maps Yahoo London summer midnight timestamps onto the true exchange date (no DST shift)', () => {
    // 2026-06-07T23:00:00Z is Monday 2026-06-08 00:00 BST in Europe/London.
    const ts = Date.parse('2026-06-07T23:00:00.000Z');
    expect(barDateInTimezone(ts, 'Europe/London')).toBe('2026-06-08');
    expect(barDateInTimezone(ts, 'UTC')).toBe('2026-06-07');
  });

  it('maps NY futures timestamps to New York calendar dates', () => {
    const ts = Date.parse('2026-12-18T05:00:00.000Z');
    expect(barDateInTimezone(ts, 'America/New_York')).toBe('2026-12-18');
  });
});

describe('Wilder ATR calculation and regimes', () => {
  it('computes exact Wilder RMA ATR(3) including gap True Range', () => {
    const bars = makeDailyBars([
      // Day 0: H-L = 10 -> TR = 10
      { o: 100, h: 105, l: 95, c: 102 },
      // Day 1: H-L = 6, |106-102|=4, |100-102|=2 -> TR = 6
      { o: 102, h: 106, l: 100, c: 104 },
      // Day 2: gap up! H-L = 4, |116-104|=12, |112-104|=8 -> TR = 12
      // Seed ATR(3) = (10 + 6 + 12) / 3 = 28 / 3 = 9.333333...
      { o: 113, h: 116, l: 112, c: 115 },
      // Day 3: H-L = 8, |120-115|=5, |112-115|=3 -> TR = 8
      // Wilder ATR = (28/3 * 2 + 8) / 3 = (56/3 + 24/3) / 3 = 80 / 9 = 8.888888...
      { o: 115, h: 120, l: 112, c: 118 },
    ]);

    const res = computeDailyAtrSeries(bars, { period: 3, timeZone: 'UTC' });
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].date).toBe('2026-05-03');
    expect(res.rows[0].trueRange).toBeCloseTo(12, 8);
    expect(res.rows[0].range).toBeCloseTo(4, 8);
    expect(res.rows[0].atr).toBeCloseTo(28 / 3, 8);

    expect(res.rows[1].date).toBe('2026-05-04');
    expect(res.rows[1].trueRange).toBeCloseTo(8, 8);
    expect(res.rows[1].atr).toBeCloseTo(80 / 9, 8);
    expect(res.rows[1].atrPct).toBeCloseTo(((80 / 9) / 118) * 100, 6);
  });

  it('deduplicates multiple bars falling on the same exchange calendar date', () => {
    const ts1 = Date.parse('2026-08-10T05:00:00.000Z');
    const ts2 = Date.parse('2026-08-10T15:00:00.000Z');
    const ts3 = Date.parse('2026-08-11T05:00:00.000Z');
    const res = computeDailyAtrSeries([
      { timestamp: ts1, open: 100, high: 105, low: 95, close: 100 },
      { timestamp: ts2, open: 100, high: 110, low: 90, close: 105 },
      { timestamp: ts3, open: 105, high: 115, low: 100, close: 110 },
    ], { period: 1, timeZone: 'America/New_York' });

    expect(res.rows).toHaveLength(2);
    expect(res.dayMap['2026-08-10'].high).toBe(110);
    expect(res.dayMap['2026-08-10'].atr).toBe(20);
  });

  it('classifies percentiles into low, normal, high, and extreme regimes', () => {
    const sorted = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(volatilityRegime(percentileRank(sorted, 10))).toBe('low');
    expect(volatilityRegime(percentileRank(sorted, 50))).toBe('normal');
    expect(volatilityRegime(percentileRank(sorted, 80))).toBe('high');
    expect(volatilityRegime(percentileRank(sorted, 100))).toBe('extreme');
  });
});

describe('ATR calendar builders and summaries', () => {
  it('builds 5-day Mon-Fri month weeks and computes weekly average ATR', () => {
    // June 2026 starts on Monday June 1.
    const dayMap = {
      '2026-06-01': { date: '2026-06-01', atr: 10, atrPct: 1, range: 12, rangePct: 1.2, trueRange: 12, rangeRatio: 1.2, expansion: 1.2, regime: 'low' },
      '2026-06-02': { date: '2026-06-02', atr: 20, atrPct: 2, range: 24, rangePct: 2.4, trueRange: 24, rangeRatio: 1.2, expansion: 1.2, regime: 'high' },
    };
    const weeks = buildAtrMonthWeeks(2026, 6, dayMap, { includeWeekends: false, sortedAtr: [10, 20] });
    expect(weeks[0].days).toEqual(['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05']);
    expect(weeks[0].tradingDays).toBe(2);
    expect(weeks[0].avgAtr).toBeCloseTo(15, 6);
    expect(weeks[0].avgRange).toBeCloseTo(18, 6);
  });

  it('includes weekends in 7-day mode for 24/7 crypto pairs', () => {
    const weeks = buildAtrMonthWeeks(2026, 6, {}, { includeWeekends: true });
    expect(weeks[0].days).toHaveLength(7);
    expect(weeks[0].days[5]).toBe('2026-06-06');
    expect(weeks[0].days[6]).toBe('2026-06-07');
  });

  it('builds mini-month cards, period summaries, weekday averages, and ATR multiples', () => {
    const rows = [
      { date: '2026-06-01', atr: 10, atrPct: 1.0, range: 8, rangePct: 0.8, trueRange: 8, rangeRatio: 0.8, expansion: 0.8, regime: 'low' },
      { date: '2026-06-02', atr: 20, atrPct: 2.0, range: 28, rangePct: 2.8, trueRange: 28, rangeRatio: 1.4, expansion: 1.4, regime: 'extreme' },
    ];
    const dayMap = Object.fromEntries(rows.map((r) => [r.date, r]));

    const mini = buildAtrMiniMonth(2026, 6, dayMap, { includeWeekends: false, today: '2026-06-02' });
    expect(mini.leading).toBe(0);
    expect(mini.count).toBe(2);
    expect(mini.avgAtr).toBeCloseTo(15, 6);
    expect(mini.cells.find((c) => c.ds === '2026-06-02')?.isToday).toBe(true);

    const summary = summarizeAtrPeriod(rows, { baselineAvg: 12, baselineAvgPct: 1.2 });
    expect(summary.avgAtr).toBeCloseTo(15, 6);
    expect(summary.peakAtrDay.date).toBe('2026-06-02');
    expect(summary.minAtrDay.date).toBe('2026-06-01');
    expect(summary.vsBaselinePct).toBeCloseTo(25, 6);
    expect(summary.expansionDays).toBe(1);

    const weekdays = summarizeAtrByWeekday(rows, { includeWeekends: false });
    expect(weekdays).toHaveLength(5);
    expect(weekdays[0].label).toBe('Mon');
    expect(weekdays[0].avgRange).toBe(8);
    expect(weekdays[1].label).toBe('Tue');
    expect(weekdays[1].avgRange).toBe(28);

    const mults = atrMultiples(20, 2000);
    expect(mults.map((m) => m.value)).toEqual([10, 20, 30, 40]);
    expect(mults[1].pct).toBeCloseTo(1, 6);
  });
});

describe('summarizeAverageMoves', () => {
  it('computes Daily, Weekly, Monthly, and Yearly average moves and excludes truncated boundary periods', () => {
    const bars = [];
    // Partial boundary year 2023 (only 2 days, tiny range 10) — should be excluded from yearly avg.
    bars.push(
      { timestamp: Date.UTC(2023, 11, 28, 12), open: 2000, high: 2005, low: 1995, close: 2000 },
      { timestamp: Date.UTC(2023, 11, 29, 12), open: 2000, high: 2005, low: 1995, close: 2000 },
    );
    // Two full years: 2024 (yearly range 400: 2000..2400) and 2025 (yearly range 600: 2400..3000).
    for (const [yr, lowBase, span] of [[2024, 2000, 400], [2025, 2400, 600]]) {
      let dayCount = 0;
      const dt = new Date(Date.UTC(yr, 0, 2, 12));
      while (dt.getUTCFullYear() === yr) {
        const dow = dt.getUTCDay();
        if (dow !== 0 && dow !== 6) {
          const frac = dayCount / 260;
          const mid = lowBase + frac * (span - 40);
          bars.push({
            timestamp: dt.getTime(),
            open: mid,
            high: mid + 40,
            low: mid,
            close: mid + 20,
          });
          dayCount += 1;
        }
        dt.setUTCDate(dt.getUTCDate() + 1);
      }
    }
    // Current partial year 2026: 1 day (Monday Jan 5, range 50).
    bars.push({
      timestamp: Date.UTC(2026, 0, 5, 12),
      open: 3000,
      high: 3050,
      low: 3000,
      close: 3025,
    });

    const moves = summarizeAverageMoves(bars, { timeZone: 'UTC' });
    expect(moves).not.toBeNull();
    // Daily avg over prior 252 days (every 2024/2025 bar has range 40).
    expect(moves.daily.avgRange).toBeCloseTo(40, 4);
    expect(moves.daily.currentRange).toBeCloseTo(50, 4);
    expect(moves.daily.progressPct).toBeCloseTo(125, 4);

    // Weekly avg should exceed daily range and exclude the 1-day partial 2026 week.
    expect(moves.weekly.sampleCount).toBe(52);
    expect(moves.weekly.avgRange).toBeGreaterThan(40);
    expect(moves.weekly.currentRange).toBeCloseTo(50, 4);

    // Monthly avg uses last 12 full months of 2025.
    expect(moves.monthly.sampleCount).toBe(12);
    expect(moves.monthly.avgRange).toBeGreaterThan(moves.weekly.avgRange);
    expect(moves.monthly.currentRange).toBeCloseTo(50, 4);

    // Yearly avg averages only full years 2024 and 2025 (ignoring 2-day 2023 and 1-day 2026).
    expect(moves.yearly.sampleCount).toBe(2);
    expect(moves.yearly.avgRange).toBeGreaterThan(450);
    expect(moves.yearly.avgRange).toBeLessThan(550);
    expect(moves.yearly.currentRange).toBeCloseTo(50, 4);
    expect(moves.yearly.currentLabel).toBe('YTD');
  });

  it('returns null for empty bars', () => {
    expect(summarizeAverageMoves([])).toBeNull();
  });
});

describe('computeAtrExhaustion and ATR lot sizing', () => {
  it('computes upside/downside ATR exhaustion targets and remaining daily room', () => {
    const ex = computeAtrExhaustion({
      date: '2026-12-22',
      open: 2620,
      high: 2635,
      low: 2610,
      close: 2628,
      atr: 40,
    });
    expect(ex.usedRange).toBe(25);
    expect(ex.remainingRoom).toBe(15);
    expect(ex.isExhausted).toBe(false);
    expect(ex.upsideTarget).toBe(2650);
    expect(ex.downsideTarget).toBe(2595);
    expect(ex.upsideRoom).toBe(22);
    expect(ex.downsideRoom).toBe(33);
    expect(ex.usedPct).toBeCloseTo(62.5, 6);

    const stretched = computeAtrExhaustion({
      date: '2026-12-22',
      open: 2620,
      high: 2670,
      low: 2610,
      close: 2665,
      atr: 40,
    });
    expect(stretched.isExhausted).toBe(true);
    expect(stretched.remainingRoom).toBe(0);
    expect(stretched.excessMove).toBe(20);
  });

  it('computes exact conservative lot sizes for Gold, FX majors, USD/JPY, indices, and crypto', () => {
    const xau = inferPairMeta('XAUUSD');
    const eurusd = inferPairMeta('EURUSD');
    const usdjpy = inferPairMeta('USDJPY');
    const nas = inferPairMeta('NAS100');
    const btc = inferPairMeta('BTCUSD');
    const eurjpy = inferPairMeta('EURJPY');

    // Gold: $100 risk / ($40 stop * 100 oz/lot) = 0.025 -> floored to 0.02 lots
    expect(computeAtrLotSize({ riskUsd: 100, stopDistance: 40, meta: xau, price: 2650 })?.size).toBe(0.02);
    // EUR/USD: $100 risk / (0.0050 * 100,000) = 0.20 lots
    expect(computeAtrLotSize({ riskUsd: 100, stopDistance: 0.005, meta: eurusd, price: 1.08 })?.size).toBe(0.2);
    // USD/JPY @ 150: $100 risk / (1.50 * (100,000 / 150)) = 0.10 lots
    expect(computeAtrLotSize({ riskUsd: 100, stopDistance: 1.5, meta: usdjpy, price: 150 })?.size).toBe(0.1);
    // NAS100: $100 risk / (200 pts * $1/pt) = 0.50 contracts
    expect(computeAtrLotSize({ riskUsd: 100, stopDistance: 200, meta: nas, price: 21000 })?.size).toBe(0.5);
    // BTC/USD: $100 risk / $2500 = 0.04 units
    expect(computeAtrLotSize({ riskUsd: 100, stopDistance: 2500, meta: btc, price: 95000 })?.size).toBe(0.04);
    // Non-USD cross returns null rather than guessing cross-rate
    expect(contractSpecForPair(eurjpy, 162)).toBeNull();
    expect(computeAtrLotSize({ riskUsd: 100, stopDistance: 1.2, meta: eurjpy, price: 162 })).toBeNull();
  });
});
