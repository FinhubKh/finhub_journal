import { useCallback, useEffect, useRef, useState } from 'react';
import { dispose, init } from 'klinecharts';
import { registerCustomOverlays } from '../lib/chart/customOverlays';
import { DEFAULT_SYMBOL, isMarketSymbol, marketSymbol } from '../lib/checklistView';
import {
  clearDrawings,
  loadDrawings,
  saveDrawings,
  serializeOverlay,
} from '../lib/chartDrawings';
import {
  DEFAULT_INTERVAL,
  chartInterval,
  fetchMarketCandles,
} from '../lib/marketCandles';

const SYMBOL_KEY = 'finhub_checklist_chart_symbol';
const INTERVAL_KEY = 'finhub:v2:chart-interval';
const DRAW_GROUP = 'drawings';

function readSavedSymbol() {
  try {
    const saved = localStorage.getItem(SYMBOL_KEY);
    if (isMarketSymbol(saved)) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULT_SYMBOL;
}

function readSavedInterval() {
  try {
    const saved = localStorage.getItem(INTERVAL_KEY);
    if (chartInterval(saved).id === saved) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULT_INTERVAL;
}

function isDarkTheme() {
  return document.documentElement.classList.contains('dark');
}

function themeStyles(dark) {
  if (!dark) {
    return {
      grid: { horizontal: { color: '#e8e8ef' }, vertical: { color: '#e8e8ef' } },
      candle: {
        bar: { upColor: '#16a34a', downColor: '#dc2626', upBorderColor: '#16a34a', downBorderColor: '#dc2626', upWickColor: '#16a34a', downWickColor: '#dc2626' },
      },
      xAxis: { axisLine: { color: '#d4d4de' }, tickText: { color: '#6b7280' }, tickLine: { color: '#d4d4de' } },
      yAxis: { axisLine: { color: '#d4d4de' }, tickText: { color: '#6b7280' }, tickLine: { color: '#d4d4de' } },
      crosshair: {
        horizontal: { line: { color: '#9ca3af' }, text: { backgroundColor: '#6b7280' } },
        vertical: { line: { color: '#9ca3af' }, text: { backgroundColor: '#6b7280' } },
      },
    };
  }
  return {
    grid: { horizontal: { color: '#27272f' }, vertical: { color: '#27272f' } },
    candle: {
      bar: { upColor: '#22c55e', downColor: '#f87171', upBorderColor: '#22c55e', downBorderColor: '#f87171', upWickColor: '#22c55e', downWickColor: '#f87171' },
    },
    xAxis: { axisLine: { color: '#3f3f46' }, tickText: { color: '#a1a1aa' }, tickLine: { color: '#3f3f46' } },
    yAxis: { axisLine: { color: '#3f3f46' }, tickText: { color: '#a1a1aa' }, tickLine: { color: '#3f3f46' } },
    crosshair: {
      horizontal: { line: { color: '#71717a' }, text: { backgroundColor: '#52525b' } },
      vertical: { line: { color: '#71717a' }, text: { backgroundColor: '#52525b' } },
    },
  };
}

function persistChartOverlays(chart, symbolId, intervalId, skipped) {
  if (!chart || skipped?.()) return;
  const overlays = chart.getOverlays({ groupId: DRAW_GROUP })
    .map(serializeOverlay)
    .filter(Boolean);
  saveDrawings(symbolId, intervalId, overlays);
}

function overlayHandlers(chart, getSymbol, getInterval, skipped, selectedIdRef) {
  return {
    onDrawEnd: () => {
      persistChartOverlays(chart, getSymbol(), getInterval(), skipped);
      return true;
    },
    onPressedMoveEnd: () => {
      persistChartOverlays(chart, getSymbol(), getInterval(), skipped);
      return true;
    },
    onSelected: ({ overlay }) => {
      if (overlay?.id) selectedIdRef.current = overlay.id;
      return false;
    },
    onDeselected: ({ overlay }) => {
      if (selectedIdRef.current === overlay?.id) selectedIdRef.current = null;
      return false;
    },
    onRemoved: ({ overlay }) => {
      if (selectedIdRef.current === overlay?.id) selectedIdRef.current = null;
      // Removal fires before getOverlays updates; persist on next tick.
      queueMicrotask(() => persistChartOverlays(chart, getSymbol(), getInterval(), skipped));
      return true;
    },
  };
}

function restoreChartOverlays(chart, symbolId, intervalId, skipped, selectedIdRef) {
  const saved = loadDrawings(symbolId, intervalId);
  if (!saved.length) return;
  chart.createOverlay(saved.map((o) => ({
    ...o,
    groupId: DRAW_GROUP,
    ...overlayHandlers(chart, () => symbolId, () => intervalId, skipped, selectedIdRef),
  })));
}

function wipeChartOverlays(chart) {
  if (!chart) return;
  const all = chart.getOverlays() || [];
  for (const overlay of all) {
    try { overlay.forceComplete?.(); } catch { /* ignore */ }
    if (overlay?.id) chart.removeOverlay({ id: overlay.id });
  }
  chart.removeOverlay({ groupId: DRAW_GROUP });
  chart.removeOverlay({});
}

/**
 * KLineChart for the Chart page: Yahoo candles via /v1/market/candles,
 * drawings stored per symbol+interval in localStorage.
 */
export function useMarketChart() {
  const hostRef = useRef(null);
  const chartRef = useRef(null);
  const drawingIdRef = useRef(null);
  const selectedIdRef = useRef(null);
  // Blocks persist/restore while trash is wiping (onRemoved + getBars race).
  const clearingRef = useRef(false);
  const symbolRef = useRef(readSavedSymbol());
  const intervalRef = useRef(readSavedInterval());
  const [symbolId, setSymbolId] = useState(readSavedSymbol);
  const [intervalId, setIntervalId] = useState(readSavedInterval);
  const [activeTool, setActiveTool] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const symbol = marketSymbol(symbolId);

  useEffect(() => {
    symbolRef.current = symbolId;
    try { localStorage.setItem(SYMBOL_KEY, symbolId); } catch { /* ignore */ }
  }, [symbolId]);

  useEffect(() => {
    intervalRef.current = intervalId;
    try { localStorage.setItem(INTERVAL_KEY, intervalId); } catch { /* ignore */ }
  }, [intervalId]);

  const syncTheme = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setStyles(themeStyles(isDarkTheme()));
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    registerCustomOverlays();
    const chart = init(host, { styles: themeStyles(isDarkTheme()) });
    chartRef.current = chart;
    if (!chart) {
      setError('Could not start chart.');
      setLoading(false);
      return undefined;
    }

    chart.setSymbol({ ticker: symbolRef.current, pricePrecision: 5, volumePrecision: 0 });
    chart.setPeriod(chartInterval(intervalRef.current).period);
    chart.setDataLoader({
      async getBars({ type, callback }) {
        if (type === 'forward' || type === 'backward') {
          callback([], false);
          return;
        }
        const sym = symbolRef.current;
        const iv = intervalRef.current;
        setLoading(true);
        setError(null);
        try {
          const bars = await fetchMarketCandles(sym, iv);
          callback(bars, false);
          // Restore drawings after bars are on the chart.
          queueMicrotask(() => {
            if (clearingRef.current) return;
            selectedIdRef.current = null;
            chart.removeOverlay({ groupId: DRAW_GROUP });
            restoreChartOverlays(chart, sym, iv, () => clearingRef.current, selectedIdRef);
          });
        } catch (err) {
          setError(err?.message || 'Could not load market data.');
          callback([], false);
        } finally {
          setLoading(false);
        }
      },
    });

    const mo = new MutationObserver(syncTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const onResize = () => chart.resize?.();
    window.addEventListener('resize', onResize);

    // TradingView-style: Delete/Backspace removes the selected drawing.
    const onKeyDown = (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const el = e.target;
      if (el instanceof HTMLElement) {
        const tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return;
      }
      const id = selectedIdRef.current;
      if (!id || !chartRef.current) return;
      e.preventDefault();
      if (drawingIdRef.current === id) drawingIdRef.current = null;
      chartRef.current.removeOverlay({ id });
      selectedIdRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      mo.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      dispose(chart);
      chartRef.current = null;
      selectedIdRef.current = null;
    };
  }, [syncTheme]);

  // Symbol / interval changes reload via setSymbol + setPeriod (DataLoader init).
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.removeOverlay({ groupId: DRAW_GROUP });
    drawingIdRef.current = null;
    selectedIdRef.current = null;
    setActiveTool(null);
    chart.setSymbol({ ticker: symbolId, pricePrecision: 5, volumePrecision: 0 });
    chart.setPeriod(chartInterval(intervalId).period);
  }, [symbolId, intervalId]);

  const startDrawing = useCallback((toolName) => {
    const chart = chartRef.current;
    if (!chart || !toolName) return;
    if (drawingIdRef.current) {
      chart.removeOverlay({ id: drawingIdRef.current });
      drawingIdRef.current = null;
    }
    setActiveTool(toolName);
    const id = chart.createOverlay({
      name: toolName,
      groupId: DRAW_GROUP,
      ...overlayHandlers(
        chart,
        () => symbolRef.current,
        () => intervalRef.current,
        () => clearingRef.current,
        selectedIdRef,
      ),
      onDrawEnd: () => {
        drawingIdRef.current = null;
        persistChartOverlays(chart, symbolRef.current, intervalRef.current, () => clearingRef.current);
        setActiveTool(null);
        return true;
      },
    });
    drawingIdRef.current = typeof id === 'string' ? id : Array.isArray(id) ? id[0] : null;
  }, []);

  const cancelDrawing = useCallback(() => {
    const chart = chartRef.current;
    if (chart && drawingIdRef.current) {
      chart.removeOverlay({ id: drawingIdRef.current });
      drawingIdRef.current = null;
    }
    setActiveTool(null);
  }, []);

  const clearAllDrawings = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    clearingRef.current = true;
    drawingIdRef.current = null;
    selectedIdRef.current = null;
    setActiveTool(null);
    wipeChartOverlays(chart);
    clearDrawings(symbolRef.current, intervalRef.current);
    saveDrawings(symbolRef.current, intervalRef.current, []);
    // onRemoved persist runs as microtasks — keep the guard up, then wipe again.
    queueMicrotask(() => {
      wipeChartOverlays(chart);
      clearDrawings(symbolRef.current, intervalRef.current);
      saveDrawings(symbolRef.current, intervalRef.current, []);
      clearingRef.current = false;
    });
  }, []);

  return {
    hostRef,
    symbolId,
    setSymbolId,
    intervalId,
    setIntervalId,
    activeTool,
    startDrawing,
    cancelDrawing,
    clearAllDrawings,
    loading,
    error,
    symbol,
  };
}
