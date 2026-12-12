import { describe, expect, it } from 'vitest';
import { analyzeCftc, crowdingRegime, leanWords, plainSummary, weeklyLean, daysSince, fearGreedBand, longShare, netOf, percentileRank, retailBias, seasonality } from './analysis.js';
import { MARKETS, REPORT_GROUPS, marketById } from './markets.js';
import { CFTC_DATASETS, POSITIONING_MARKETS, fetchCftc, fetchMonthly, fetchSentiment, findPositioningMarket, parseCftcRow } from '../../../backend/api/positioning-handler.mjs';

const row = (date, small, lead = { long: 100, short: 50 }) => ({
  date,
  openInterest: 1000,
  groups: { managedMoney: lead, smallTraders: small },
});

describe('net and shares', () => {
  it('computes net and long share', () => {
    expect(netOf({ long: 10, short: 4 })).toBe(6);
    expect(netOf({ long: null, short: 4 })).toBeNull();
    expect(longShare({ long: 30, short: 70 })).toBe(30);
    expect(longShare({ long: 0, short: 0 })).toBeNull();
  });
  it('ranks a value in its history and needs enough points', () => {
    const hist = Array.from({ length: 50 }, (_, i) => i);
    expect(percentileRank(49, hist)).toBe(100);
    expect(percentileRank(24, hist)).toBe(50);
    expect(percentileRank(5, [1, 2, 3])).toBeNull();
  });
  it('classifies crowding', () => {
    expect(crowdingRegime(95)).toBe('crowded-long');
    expect(crowdingRegime(50)).toBe('balanced');
    expect(crowdingRegime(5)).toBe('crowded-short');
    expect(crowdingRegime(null)).toBe('unavailable');
  });
});

describe('analyzeCftc', () => {
  const rows = Array.from({ length: 60 }, (_, i) => row(`2026-01-${String(60 - i).padStart(2, '0')}`, { long: 40, short: 60 }, { long: 100 + (60 - i), short: 50 }));
  it('summarises the latest report with changes and percentile', () => {
    const a = analyzeCftc(rows, 'disaggregated');
    const mm = a.groups.find((g) => g.key === 'managedMoney');
    expect(a.lead.key).toBe('managedMoney');
    expect(mm.net).toBe(110);
    expect(mm.change1w).toBe(1);
    expect(mm.change4w).toBe(4);
    expect(mm.percentile).toBe(100);
    expect(mm.regime).toBe('crowded-long');
    expect(mm.history[0].net).toBeLessThan(mm.history.at(-1).net); // oldest first
  });
  it('returns null for no rows', () => {
    expect(analyzeCftc([], 'tff')).toBeNull();
  });
});

describe('retailBias', () => {
  const a = (long, short) => analyzeCftc([row('2026-01-01', { long, short })], 'disaggregated');
  it('reads a long-crowded crowd as contrarian bearish', () => {
    const r = retailBias(a(80, 20));
    expect(r.crowd).toBe('crowded-long');
    expect(r.contrarian).toBe('bearish');
  });
  it('flips for inverted contracts', () => {
    expect(retailBias(a(80, 20), { inverted: true }).contrarian).toBe('bullish');
  });
  it('is neutral near balance', () => {
    expect(retailBias(a(50, 50)).contrarian).toBe('neutral');
  });
});

describe('fearGreedBand', () => {
  it('bands the value', () => {
    expect(fearGreedBand(7)).toBe('Extreme fear');
    expect(fearGreedBand(50)).toBe('Neutral');
    expect(fearGreedBand(90)).toBe('Extreme greed');
  });
});

describe('seasonality', () => {
  it('averages month-of-year returns from consecutive closes', () => {
    const m = [
      { year: 2020, month: 12, close: 100 },
      { year: 2021, month: 1, close: 110 }, // +10% Jan
      { year: 2021, month: 2, close: 99 }, // -10% Feb
      { year: 2021, month: 12, close: 120 }, // gap: Nov missing, skipped
      { year: 2022, month: 1, close: 108 }, // -10% Jan
    ];
    const s = seasonality(m);
    expect(s[0].n).toBe(2);
    expect(s[0].avg).toBeCloseTo(0, 5);
    expect(s[0].winRate).toBe(50);
    expect(s[1].avg).toBeCloseTo(-10, 5);
    expect(s[11].n).toBe(0); // Dec 2021 follows a gap
    expect(s[11].avg).toBeNull();
  });
});

describe('daysSince', () => {
  it('counts whole days', () => {
    expect(daysSince('2026-12-08', Date.parse('2026-12-12T12:00:00Z'))).toBe(4);
  });
});

describe('market tables', () => {
  it('client and server agree on ids', () => {
    expect(MARKETS.map((m) => m.id).sort()).toEqual(POSITIONING_MARKETS.map((m) => m.id).sort());
  });
  it('flags inverted contracts the same way', () => {
    for (const m of MARKETS) expect(Boolean(m.invert)).toBe(Boolean(findPositioningMarket(m.id).invert));
  });
  it('uses a known dataset with matching group definitions', () => {
    for (const m of POSITIONING_MARKETS) expect(CFTC_DATASETS[m.dataset]).toBeTruthy();
    expect(Object.keys(REPORT_GROUPS).sort()).toEqual(['disaggregated', 'tff']);
    expect(marketById('NOPE')).toBeNull();
  });
});

describe('server parsing', () => {
  it('parses a disaggregated row', () => {
    const r = parseCftcRow(
      { report_date_as_yyyy_mm_dd: '2026-12-08T00:00:00.000', open_interest_all: '100', m_money_positions_long_all: '10', m_money_positions_short_all: '4', swap_positions_long_all: '1', swap__positions_short_all: '9', nonrept_positions_long_all: '5', nonrept_positions_short_all: '6' },
      'disagg',
    );
    expect(r.date).toBe('2026-12-08');
    expect(r.groups.managedMoney).toEqual({ long: 10, short: 4 });
    expect(r.groups.swapDealers).toEqual({ long: 1, short: 9 });
  });
  it('parses a TFF row and rejects a row with no date', () => {
    const r = parseCftcRow({ report_date_as_yyyy_mm_dd: '2026-12-08T00:00:00.000', lev_money_positions_long: '7', lev_money_positions_short: '3' }, 'tff');
    expect(r.groups.leveragedFunds).toEqual({ long: 7, short: 3 });
    expect(parseCftcRow({}, 'tff')).toBeNull();
  });
  const ok = (body) => async () => ({ ok: true, json: async () => body });
  it('fetchCftc returns rows newest first and errors on empty', async () => {
    const m = findPositioningMarket('XAUUSD');
    const good = await fetchCftc(m, ok([{ report_date_as_yyyy_mm_dd: '2026-12-08T00:00:00.000', market_and_exchange_names: 'GOLD' }]));
    expect(good.status).toBe(200);
    expect(good.body.report).toBe('disaggregated');
    expect((await fetchCftc(m, ok([]))).status).toBe(502);
  });
  it('fetchMonthly drops the open month and bad closes', async () => {
    const t = (y, mo) => Date.UTC(y, mo, 1) / 1000;
    const body = { chart: { result: [{ timestamp: [t(2026, 9), t(2026, 10), t(2026, 11)], indicators: { quote: [{ close: [10, null, 12] }] } }] } };
    const r = await fetchMonthly(findPositioningMarket('XAUUSD'), ok(body), new Date('2026-12-12T00:00:00Z'));
    expect(r.body.months).toEqual([{ year: 2026, month: 10, close: 10 }]);
  });
  it('fetchMonthly puts a bar stamped at the end of the previous UTC month into the right month', async () => {
    const body = { chart: { result: [{ timestamp: [Date.UTC(2026, 8, 30, 22) / 1000, Date.UTC(2026, 9, 31, 23) / 1000], indicators: { quote: [{ close: [1.1, 1.2] }] } }] } };
    const r = await fetchMonthly(findPositioningMarket('EURUSD'), ok(body), new Date('2026-12-12T00:00:00Z'));
    expect(r.body.months.map((x) => `${x.year}-${x.month}`)).toEqual(['2026-10', '2026-11']);
  });
  it('fetchSentiment tolerates a blocked Binance', async () => {
    const fng = { data: [{ value: '7', value_classification: 'Extreme Fear', timestamp: '1797033600' }] };
    const fetchImpl = async (url) => (String(url).includes('alternative.me') ? { ok: true, json: async () => fng } : { ok: false, status: 451 });
    const r = await fetchSentiment(findPositioningMarket('BTCUSD'), fetchImpl);
    expect(r.body.fearGreed.value).toBe(7);
    expect(r.body.crypto).toBeNull();
  });
});

describe('plain English', () => {
  it('words a long share', () => {
    expect(leanWords(84).side).toBe('up');
    expect(leanWords(50).side).toBe('even');
    expect(leanWords(20).text).toBe('Mostly betting on a fall');
    expect(leanWords(null).side).toBe('none');
  });
  const mk = (week) => ({ date: week, openInterest: 1, groups: {
    managedMoney: { long: 120_000 + week.long, short: 28_000 + week.short },
    producers: { long: 12_000, short: 13_000 + week.pShort },
    swapDealers: { long: 25_000, short: 196_000 + week.sShort },
    smallTraders: { long: 40_000, short: 20_000 },
  } });
  // newest first: this week vs last week
  const rows = [mk({ long: -9117, short: 0, pShort: 6000, sShort: 8000 }), mk({ long: 0, short: 0, pShort: 0, sShort: 0 })]
    .map((r, i) => ({ ...r, date: `2026-12-0${8 - i * 7 < 8 ? 1 : 8}` }));
  it('reports who closed longs and who added shorts, and the weekly lean', () => {
    const a = analyzeCftc(rows, 'disaggregated');
    const text = plainSummary(a, { pair: 'Gold' }).join(' | ');
    expect(text).toMatch(/closed 9,117 long contracts/);
    expect(text).toMatch(/producers & merchants added 6,000 short contracts/);
    expect(text).toMatch(/swap dealers added 8,000 short contracts/);
    expect(text).toMatch(/3 of the 3 big groups sold/);
    expect(text).toMatch(/weekly lean is bearish/);
    expect(text).toMatch(/Small traders \(retail\) still hold more longs than shorts/);
    expect(weeklyLean(a).lean).toBe('bearish');
  });
  it('flips longs and shorts for inverted contracts', () => {
    const a = analyzeCftc(rows, 'disaggregated');
    expect(weeklyLean(a, { inverted: true }).lean).toBe('bullish');
    expect(plainSummary(a, { inverted: true, pair: 'USD/JPY' }).join(' ')).toMatch(/closed 9,117 short contracts/);
  });
  it('is mixed when the big groups disagree, and empty without data', () => {
    const a = analyzeCftc([mk({ long: -500, short: 0, pShort: -100, sShort: 0 }), mk({ long: 0, short: 0, pShort: 0, sShort: 0 })], 'disaggregated');
    expect(weeklyLean(a).lean).toBe('mixed');
    expect(plainSummary(null)).toEqual([]);
  });
});
