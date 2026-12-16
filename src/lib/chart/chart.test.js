import { describe, expect, it } from 'vitest';
import { canAddDrawing, countStoredDrawings, buildLayout, layoutsEqual, normalizeLayout, pickLayout, readLocalLayout, serializeOverlays, writeLocalLayout } from './drawings.js';
import { sampleCandles, parseBinanceKlines, parseBinanceWsKline, binanceKlinesUrl, candleFromTick } from './candles.js';
import { arrowHead, changeText, riskReward, takeProfitPrice } from './overlayMath.js';
import { symbolGroups, timeframe, chartSymbol, isLiveSymbol } from './markets.js';

const done = (extra = {}) => ({ name: 'segment', currentStep: -1, points: [{ timestamp: 1, value: 2 }], ...extra });

describe('serializeOverlays', () => {
  it('keeps only finished overlays', () => {
    const out = serializeOverlays([done(), done({ currentStep: 2 }), null]);
    expect(out).toHaveLength(1);
  });
  it('drops non-finite points and empty overlays', () => {
    expect(serializeOverlays([done({ points: [{ timestamp: 1 }] })])).toEqual([]);
  });
  it('keeps lock, hidden and styles', () => {
    const [o] = serializeOverlays([done({ lock: true, visible: false, styles: { line: { color: 'red' } } })]);
    expect(o).toMatchObject({ lock: true, visible: false, styles: { line: { color: 'red' } } });
  });
});

describe('layouts', () => {
  it('normalizes garbage', () => {
    expect(normalizeLayout('x').drawings).toEqual([]);
    expect(normalizeLayout({ drawings: [{ name: 'a', points: [] }, { name: 'b', points: [{}] }] }).drawings).toHaveLength(1);
  });
  it('buildLayout drops VOL indicator', () => {
    const l = buildLayout({ overlays: [], indicators: [{ name: 'VOL' }, { name: 'MA', paneId: 'candle_pane' }] });
    expect(l.indicators.map((i) => i.name)).toEqual(['MA']);
  });
  it('compares equal layouts', () => {
    expect(layoutsEqual(null, { drawings: [] })).toBe(true);
  });
  it('round-trips local storage', () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    const layout = buildLayout({ overlays: [done()], indicators: [] });
    expect(writeLocalLayout(storage, 'u', 'XAUUSD', layout, 5)).toBe(true);
    expect(readLocalLayout(storage, 'u', 'XAUUSD').savedAt).toBe(5);
    expect(readLocalLayout(storage, 'u', 'EURUSD')).toBeNull();
  });
  it('pickLayout prefers the newer copy', () => {
    const l = (n) => ({ layout: { drawings: [{ name: n, points: [{ timestamp: 1, value: 1 }] }] }, savedAt: 0 });
    const local = { ...l('local'), savedAt: 10 };
    const remote = { ...l('remote'), savedAt: 20 };
    expect(pickLayout(local, remote).source).toBe('remote');
    expect(pickLayout({ ...local, savedAt: 30 }, remote).source).toBe('local');
    expect(pickLayout(null, remote).source).toBe('remote');
    expect(pickLayout(local, null).source).toBe('local');
    expect(pickLayout(null, null).source).toBe('none');
  });
});

describe('candles and markets', () => {
  it('sampleCandles are deterministic and window-independent', () => {
    const a = sampleCandles('EURUSD', '15m', { endTs: 1_700_000_000_000, count: 10 });
    const b = sampleCandles('EURUSD', '15m', { endTs: 1_700_000_000_000, count: 5 });
    expect(a).toHaveLength(10);
    expect(a.slice(-5)).toEqual(b);
    expect(a.every((c) => c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close))).toBe(true);
  });
  it('parses binance rows and live websocket kline messages', () => {
    const c = parseBinanceKlines([[1, '2', '3', '1', '2.5', '10'], ['bad']]);
    expect(c).toEqual([{ timestamp: 1, open: 2, high: 3, low: 1, close: 2.5, volume: 10 }]);
    expect(binanceKlinesUrl('h', 'BTCUSDT', '1D', { limit: 5, endTime: 9 })).toContain('interval=1d');
    expect(parseBinanceWsKline({ k: { t: 1700000000000, o: '95000', h: '95100', l: '94950', c: '95080', v: '12.5' } }))
      .toEqual({ timestamp: 1700000000000, open: 95000, high: 95100, low: 94950, close: 95080, volume: 12.5 });
    expect(parseBinanceWsKline({ k: null })).toBeNull();
  });
  it('groups symbols and falls back', () => {
    expect(symbolGroups().map(([g]) => g)).toContain('Forex');
    expect(chartSymbol('nope').id).toBe('XAUUSD');
    expect(timeframe('nope').id).toBe('15m');
  });
  it('marks FX/metals as live via relay', () => {
    expect(chartSymbol('XAUUSD').provider).toBe('relay');
    expect(isLiveSymbol('XAUUSD')).toBe(true);
    expect(isLiveSymbol('BTCUSDT')).toBe(true);
  });
  it('rolls ticks into the current candle', () => {
    const tf = 60_000;
    const t0 = 1_700_000_000_000;
    const first = candleFromTick(null, 100, t0 + 5_000, tf);
    expect(first).toMatchObject({ open: 100, high: 100, low: 100, close: 100 });
    const next = candleFromTick(first, 101, t0 + 10_000, tf);
    expect(next.timestamp).toBe(first.timestamp);
    expect(next).toMatchObject({ open: 100, high: 101, low: 100, close: 101 });
  });
});

describe('custom overlay math', () => {
  it('take profit is 2R opposite the stop', () => {
    expect(takeProfitPrice(100, 95)).toBe(110);
    expect(takeProfitPrice(100, 105)).toBe(90);
    expect(riskReward(100, 95, 110)).toBe(2);
    expect(riskReward(100, 100, 110)).toBe(0);
  });
  it('formats change', () => {
    expect(changeText(100, 110)).toBe('+10.00 (+10.00%)');
    expect(changeText(100, 90)).toBe('-10.00 (-10.00%)');
  });
  it('arrowHead ends at the tip', () => {
    const h = arrowHead({ x: 0, y: 0 }, { x: 10, y: 0 });
    expect(h[1]).toEqual({ x: 10, y: 0 });
    expect(h[0].x).toBeLessThan(10);
  });
});

describe('drawing limit', () => {
  it('allows up to 20 in total', () => {
    expect(canAddDrawing(19, 0)).toBe(true);
    expect(canAddDrawing(10, 10)).toBe(false);
    expect(canAddDrawing(5, 15)).toBe(false);
  });
  it('counts other symbols only', () => {
    const store = new Map();
    const storage = {
      get length() { return store.size; },
      key: (i) => [...store.keys()][i],
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
    const l = buildLayout({ overlays: [done(), done()], indicators: [] });
    writeLocalLayout(storage, 'u', 'XAUUSD', l);
    writeLocalLayout(storage, 'u', 'EURUSD', l);
    writeLocalLayout(storage, 'other', 'EURUSD', l);
    expect(countStoredDrawings(storage, 'u', 'XAUUSD')).toBe(2);
  });
});

import { readFileSync } from 'node:fs';

// KLineChart v10 ships only these built-in overlays; anything else in the toolbar must be custom.
const BUILTIN = ['fibonacciLine', 'horizontalRayLine', 'horizontalSegment', 'horizontalStraightLine', 'parallelStraightLine', 'priceChannelLine', 'priceLine', 'rayLine', 'segment', 'straightLine', 'verticalRayLine', 'verticalSegment', 'verticalStraightLine', 'simpleAnnotation', 'simpleTag', 'brush'];

describe('toolbar tools exist', () => {
  it('every tool offered is built in or registered as custom', () => {
    const page = readFileSync(new URL('../../v2/pages/chart/ChartPage.jsx', import.meta.url), 'utf8');
    const custom = [...readFileSync(new URL('./customOverlays.js', import.meta.url), 'utf8').matchAll(/^\s{4}name: '(\w+)'/gm)].map((m) => m[1]);
    const tools = [...page.matchAll(/\['(\w+)', '[^']+'\]/g)].map((m) => m[1]);
    expect(tools.length).toBeGreaterThan(20);
    const missing = tools.filter((n) => !BUILTIN.includes(n) && !custom.includes(n));
    expect(missing).toEqual([]);
  });
});
