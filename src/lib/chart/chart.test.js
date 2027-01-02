import { afterEach, describe, expect, it, vi } from 'vitest';
import { canAddDrawing, countStoredDrawings, countStoredLayouts, buildLayout, layoutsEqual, normalizeLayout, pickLayout, readLocalLayout, serializeOverlays, writeLocalLayout } from './drawings.js';
import {
  sampleCandles,
  parseBinanceKlines,
  parseBinanceWsKline,
  binanceKlinesUrl,
  candleFromTick,
  clearCandleCache,
  fetchCandles,
  hasMoreCandleHistory,
  olderPageRequestCount,
  takeOlderCandles,
} from './candles.js';
import { arrowHead, changeText, riskReward, takeProfitPrice } from './overlayMath.js';
import { computeNoteAnchor, createDrawingNoteFigure, getDrawingNoteText } from './drawingNotes.js';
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
  it('persists non-empty drawing notes and omits cleared empty strings', () => {
    const [withNote] = serializeOverlays([done({ name: 'rect', extendData: 'POI' })]);
    expect(withNote.extendData).toBe('POI');
    const [cleared] = serializeOverlays([done({ name: 'rect', extendData: '' })]);
    expect(cleared.extendData).toBeUndefined();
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
  afterEach(() => {
    clearCandleCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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
  it('asks for one extra older bar and keeps a full page after dropping the overlap', () => {
    expect(olderPageRequestCount(500)).toBe(501);
    const beforeTs = 1_700_000_900_000;
    const rows = Array.from({ length: 501 }, (_, i) => ({
      timestamp: beforeTs - (500 - i) * 900_000,
      open: 1, high: 1, low: 1, close: 1, volume: 1,
    }));
    const page = takeOlderCandles(rows, beforeTs, 500);
    expect(page).toHaveLength(500);
    expect(page.every((c) => c.timestamp < beforeTs)).toBe(true);
    expect(hasMoreCandleHistory(page, 500)).toBe(true);
    expect(hasMoreCandleHistory(page.slice(1), 500)).toBe(false);
  });
  it('loads a full older relay page and reuses the in-memory cache', async () => {
    clearCandleCache();
    const beforeTs = 1_798_015_500_000;
    const candles = Array.from({ length: 501 }, (_, i) => ({
      timestamp: beforeTs - (500 - i) * 900_000,
      open: 3600, high: 3601, low: 3599, close: 3600.5, volume: 10,
    }));
    const fetchMock = vi.fn(async (url) => {
      expect(String(url)).toContain('count=501');
      expect(String(url)).toContain(`beforeTs=${beforeTs}`);
      return { ok: true, json: async () => ({ candles }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = await fetchCandles('XAUUSD', '15m', { beforeTs, count: 500 });
    const second = await fetchCandles('XAUUSD', '15m', { beforeTs, count: 500 });
    expect(first).toHaveLength(500);
    expect(first[0].timestamp).toBeLessThan(beforeTs);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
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

describe('drawing notes', () => {
  it('extracts trimmed note text from string or object extendData', () => {
    expect(getDrawingNoteText('  POI  ')).toBe('POI');
    expect(getDrawingNoteText({ note: 'H4 OB' })).toBe('H4 OB');
    expect(getDrawingNoteText('   ')).toBe('');
    expect(getDrawingNoteText(null)).toBe('');
  });
  it('anchors notes cleanly for zones, horizontal lines, price lines, and channels', () => {
    const bounding = { width: 800, height: 500 };
    expect(computeNoteAnchor('rect', [{ x: 100, y: 120 }, { x: 300, y: 200 }], bounding))
      .toEqual({ x: 200, y: 160, align: 'center', baseline: 'middle' });
    // Partially scrolled-off wide POI box centers within visible span
    expect(computeNoteAnchor('rect', [{ x: -200, y: 120 }, { x: 208, y: 200 }], bounding).x).toBe(108);
    // Horizontal line clamps to edge when anchor point scrolls off-screen
    expect(computeNoteAnchor('horizontalStraightLine', [{ x: -50, y: 180 }], bounding))
      .toEqual({ x: 14, y: 174, align: 'left', baseline: 'bottom' });
    // Price line keeps note clear of built-in price label at coordinates[0].x
    expect(computeNoteAnchor('priceLine', [{ x: 100, y: 200 }], bounding).x).toBeGreaterThan(180);
    // Parallel channel centers note between the two channel lines
    expect(computeNoteAnchor('parallelStraightLine', [{ x: 100, y: 200 }, { x: 300, y: 200 }, { x: 200, y: 260 }], bounding))
      .toEqual({ x: 200, y: 230, align: 'center', baseline: 'middle' });
  });
  it('builds a theme-aware drawing_note figure matching the overlay border color', () => {
    const darkChart = { getStyles: () => ({ overlay: { line: { color: '#0f9f6e' }, text: { family: 'Inter' } }, crosshair: { horizontal: { text: { backgroundColor: '#161922' } } } }) };
    const fig = createDrawingNoteFigure('rect', {
      coordinates: [{ x: 100, y: 100 }, { x: 260, y: 180 }],
      bounding: { width: 800, height: 500 },
      overlay: { extendData: 'POI', styles: { rect: { borderColor: '#f59e0b' } } },
      chart: darkChart,
    });
    expect(fig).toMatchObject({
      key: 'drawing_note',
      type: 'text',
      attrs: { x: 180, y: 140, text: 'POI', align: 'center', baseline: 'middle' },
      styles: { borderColor: '#f59e0b', color: '#f3f4f6' },
    });
    expect(createDrawingNoteFigure('rect', {
      coordinates: [{ x: 100, y: 100 }, { x: 260, y: 180 }],
      bounding: { width: 800, height: 500 },
      overlay: { extendData: '' },
      chart: darkChart,
    })).toBeNull();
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

describe('countStoredLayouts', () => {
  it('counts other symbols that have at least one drawing, for this user only', () => {
    const store = new Map();
    const storage = {
      get length() { return store.size; },
      key: (i) => [...store.keys()][i],
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
    const done = () => ({ id: 'o', name: 'segment', currentStep: -1, points: [{ timestamp: 1, value: 1 }, { timestamp: 2, value: 2 }] });
    const withDrawing = buildLayout({ overlays: [done()], indicators: [] });
    const empty = buildLayout({ overlays: [], indicators: [] });
    writeLocalLayout(storage, 'u', 'XAUUSD', withDrawing);
    writeLocalLayout(storage, 'u', 'EURUSD', withDrawing);
    writeLocalLayout(storage, 'u', 'GBPUSD', empty);
    writeLocalLayout(storage, 'other', 'EURUSD', withDrawing);
    expect(countStoredLayouts(storage, 'u', 'XAUUSD')).toBe(1);
    expect(countStoredLayouts(storage, 'u', 'BTCUSD')).toBe(2);
  });
});

import { readFileSync } from 'node:fs';
import { DRAWING_TOOL_GROUPS, drawingToolsInGroup } from './drawingTools.js';

// KLineChart v10 ships only these built-in overlays; anything else in the toolbar must be custom.
const BUILTIN = ['fibonacciLine', 'horizontalRayLine', 'horizontalSegment', 'horizontalStraightLine', 'parallelStraightLine', 'priceChannelLine', 'priceLine', 'rayLine', 'segment', 'straightLine', 'verticalRayLine', 'verticalSegment', 'verticalStraightLine', 'simpleAnnotation', 'simpleTag', 'brush'];

describe('toolbar tools exist', () => {
  it('every tool offered is built in or registered as custom', () => {
    const custom = [...readFileSync(new URL('./customOverlays.js', import.meta.url), 'utf8').matchAll(/^\s{4}name: '(\w+)'/gm)].map((m) => m[1]);
    const tools = DRAWING_TOOL_GROUPS.flatMap((group) => drawingToolsInGroup(group).map((tool) => tool.name));
    expect(tools.length).toBeGreaterThan(20);
    const missing = tools.filter((n) => !BUILTIN.includes(n) && !custom.includes(n));
    expect(missing).toEqual([]);
  });
});
