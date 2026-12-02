import { useCallback, useEffect, useRef, useState } from 'react';
import { dispose, init } from 'klinecharts';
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

function persistChartOverlays(chart, symbolId, intervalId) {
  if (!chart) return;
  const overlays = chart.getOverlays({ groupId: DRAW_GROUP })
    .map(serializeOverlay)
    .filter(Boolean);
  saveDrawings(symbolId, intervalId, overlays);
}

function restoreChartOverlays(chart, symbolId, intervalId) {
  const saved = loadDrawings(symbolId, intervalId);
  if (!saved.length) return;
  chart.createOverlay(saved.map((o) => ({
    ...o,
    groupId: DRAW_GROUP,
    onDrawEnd: () => {
      persistChartOverlays(chart, symbolId, intervalId);
      return true;
    },
    onPressedMoveEnd: () => {
      persistChartOverlays(chart, symbolId, intervalId);
      return true;
    },
    onRemoved: () => {
      // Removal fires before getOverlays updates; persist on next tick.
      queueMicrotask(() => persistChartOverlays(chart, symbolId, intervalId));
      return true;
    },
  })));
}

/**
 * KLineChart for the Chart page: Yahoo candles via /v1/market/candles,
 * drawings stored per symbol+interval in localStorage.
 */
export function useMarketChart() {
  const hostRef = useRef(null);
  const chartRef = useRef(null);
  const drawingIdRef = useRef(null);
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
            chart.removeOverlay({ groupId: DRAW_GROUP });
            restoreChartOverlays(chart, sym, iv);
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

    return () => {
      mo.disconnect();
      window.removeEventListener('resize', onResize);
      dispose(chart);
      chartRef.current = null;
    };
  }, [syncTheme]);

  // Symbol / interval changes reload via setSymbol + setPeriod (DataLoader init).
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.removeOverlay({ groupId: DRAW_GROUP });
    drawingIdRef.current = null;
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
      onDrawEnd: () => {
        drawingIdRef.current = null;
        persistChartOverlays(chart, symbolRef.current, intervalRef.current);
        setActiveTool(null);
        return true;
      },
      onPressedMoveEnd: () => {
        persistChartOverlays(chart, symbolRef.current, intervalRef.current);
        return true;
      },
      onRemoved: () => {
        queueMicrotask(() => persistChartOverlays(chart, symbolRef.current, intervalRef.current));
        return true;
      },
    });
    drawingIdRef.current = typeof id === 'string' ? id : null;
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
    drawingIdRef.current = null;
    chart.removeOverlay({ groupId: DRAW_GROUP });
    clearDrawings(symbolRef.current, intervalRef.current);
    setActiveTool(null);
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
