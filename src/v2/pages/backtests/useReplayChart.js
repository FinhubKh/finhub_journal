import { useCallback, useEffect, useRef, useState } from 'react';
import { dispose, init } from 'klinecharts';
import { chartStyles } from '../../../hooks/useKlineChart';
import { registerCustomOverlays } from '../../../lib/chart/customOverlays';
import { getDrawingNoteText } from '../../../lib/chart/drawingNotes';
import { withDrawingNote } from '../../../lib/chart/fibRetracement';
import { chartSymbol, timeframe } from '../../../lib/chart/markets';
import { takeProfitPrice } from '../../../lib/chart/overlayMath';

const TEXT_TOOLS = new Set(['text', 'simpleAnnotation', 'simpleTag']);
const INDICATOR_PANES = { MA: 'candle_pane', EMA: 'candle_pane', BOLL: 'candle_pane' };
const REPLAY_LINES_GROUP = 'replay_positions';
const REPLAY_MARKERS_GROUP = 'replay_trade_markers';
const isUserOverlay = (o) => o && o.groupId !== REPLAY_LINES_GROUP && o.groupId !== REPLAY_MARKERS_GROUP;

/**
 * KLineChart v10 wrapper tailored for Strategy Lab Manual Bar Replay.
 * - Strictly renders only the revealed candle slice (zero future look-ahead).
 * - Appends new candles bar-by-bar via KLineChart's `subscribeBar` callback with zero flicker.
 * - Supports full drawing tools, indicators, draggable SL/TP overlays, trade markers,
 *   and pixel-to-bar lookup for TradingView-style "Cut on Chart".
 */
export default function useReplayChart({ containerRef, symbolId, tfId, tokens, isDark }) {
  const chartRef = useRef(null);
  const visibleBarsRef = useRef([]);
  const barSinkRef = useRef(null);
  const activeDragIdRef = useRef(null);
  const lineCallbacksRef = useRef({});
  const lineSigRef = useRef(new Map());
  const liveRef = useRef({ magnet: false, locked: false, hidden: false });

  const [ready, setReady] = useState(false);
  const [indicators, setIndicators] = useState([]);
  const [showVolume, setShowVolume] = useState(false);
  const [chartType, setChartTypeState] = useState('candle_solid');
  const [activeTool, setActiveTool] = useState(null);
  const [selected, setSelected] = useState(null);
  const [magnet, setMagnetState] = useState(false);
  const [locked, setLockedState] = useState(false);
  const [hidden, setHiddenState] = useState(false);

  liveRef.current = { magnet, locked, hidden };

  const drawingHandlers = useCallback(() => ({
    onDrawEnd: ({ overlay }) => {
      setActiveTool(null);
      if (TEXT_TOOLS.has(overlay.name)) {
        setSelected({
          id: overlay.id,
          name: overlay.name,
          note: typeof overlay.extendData === 'string' ? overlay.extendData : 'Text',
          editTick: Date.now(),
        });
      } else if ((overlay.name === 'longPosition' || overlay.name === 'shortPosition') && overlay.points?.length === 2) {
        const [p0, p1] = overlay.points;
        if (Number.isFinite(p0?.value) && Number.isFinite(p1?.value)) {
          const tpVal = takeProfitPrice(p0.value, p1.value);
          chartRef.current?.overrideOverlay({
            id: overlay.id,
            points: [
              p0,
              p1,
              {
                ...(p1.timestamp != null ? { timestamp: p1.timestamp } : {}),
                ...(p1.dataIndex != null ? { dataIndex: p1.dataIndex } : {}),
                value: tpVal,
              },
            ],
          });
        }
      }
    },
    onRemoved: ({ overlay }) => {
      setSelected((s) => (s?.id === overlay.id ? null : s));
    },
    onSelected: ({ overlay }) => setSelected((s) => ({
      id: overlay.id,
      name: overlay.name,
      note: typeof overlay.extendData === 'string' ? overlay.extendData : getDrawingNoteText(overlay.extendData),
      editTick: s?.id === overlay.id ? (s.editTick || 0) : 0,
    })),
    onDeselected: ({ overlay }) => setSelected((s) => (s?.id === overlay.id ? null : s)),
    onDoubleClick: ({ overlay }) => {
      setSelected({
        id: overlay.id,
        name: overlay.name,
        note: typeof overlay.extendData === 'string' ? overlay.extendData : getDrawingNoteText(overlay.extendData),
        editTick: Date.now(),
      });
    },
  }), []);

  // Mount chart once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    registerCustomOverlays();
    const chart = init(el, { styles: chartStyles(tokens, isDark, { showLastPriceLine: true }) });
    if (!chart) return undefined;
    chartRef.current = chart;

    chart.setDataLoader({
      getBars: ({ type, callback }) => {
        if (type === 'init') {
          callback(visibleBarsRef.current.slice(), { forward: false, backward: false });
          return;
        }
        callback([], { forward: false, backward: false });
      },
      subscribeBar: ({ callback }) => {
        barSinkRef.current = callback;
      },
      unsubscribeBar: () => {
        barSinkRef.current = null;
      },
    });

    const sym = chartSymbol(symbolId);
    chart.setPeriod(timeframe(tfId).period);
    chart.setSymbol({ ticker: sym.id, pricePrecision: sym.decimals, volumePrecision: 0 });
    setReady(true);

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      barSinkRef.current = null;
      lineSigRef.current.clear();
      ro.disconnect();
      dispose(el);
      chartRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync theme tokens
  useEffect(() => {
    chartRef.current?.setStyles(chartStyles(tokens, isDark, { showLastPriceLine: true }));
  }, [tokens, isDark, ready]);

  // Delete / Backspace removes selected drawing; Escape cancels in-progress drawing
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      const chart = chartRef.current;
      if (!chart) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        setSelected((sel) => {
          if (sel) {
            chart.removeOverlay({ id: sel.id });
            e.preventDefault();
          }
          return sel;
        });
      } else if (e.key === 'Escape') {
        for (const o of chart.getOverlays()) {
          if (isUserOverlay(o) && o.currentStep !== -1) chart.removeOverlay({ id: o.id });
        }
        setActiveTool(null);
      }
    };
    const onReleaseDrag = () => {
      activeDragIdRef.current = null;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', onReleaseDrag);
    window.addEventListener('blur', onReleaseDrag);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', onReleaseDrag);
      window.removeEventListener('blur', onReleaseDrag);
    };
  }, []);

  /** Replace the full visible candle history (on load, date jump, cut, MTF switch, or reset). */
  const setVisibleBars = useCallback((bars, nextSymbolId, nextTfId, { clearDrawings = false } = {}) => {
    const chart = chartRef.current;
    // Clone once into a mutable ref buffer so subsequent bar ticks use O(1) push().
    visibleBarsRef.current = Array.isArray(bars) ? bars.slice() : [];
    if (!chart) return;
    if (clearDrawings) {
      for (const o of chart.getOverlays()) {
        if (isUserOverlay(o)) chart.removeOverlay({ id: o.id });
      }
      lineSigRef.current.clear();
      setSelected(null);
      setActiveTool(null);
    }
    const sym = chartSymbol(nextSymbolId || symbolId);
    const tf = timeframe(nextTfId || tfId);
    const curP = chart.getPeriod?.();
    const periodChanged = !curP || curP.type !== tf.period.type || curP.span !== tf.period.span;
    const curS = chart.getSymbol?.();
    const symbolChanged = !curS || curS.ticker !== sym.id;
    if (periodChanged) chart.setPeriod(tf.period);
    if (symbolChanged) chart.setSymbol({ ticker: sym.id, pricePrecision: sym.decimals, volumePrecision: 0 });
    if (!periodChanged && !symbolChanged) chart.resetData();
  }, [symbolId, tfId]);

  /** Stream one newly revealed candle onto the chart in O(1) with zero array copies. */
  const appendBar = useCallback((bar, { follow = false } = {}) => {
    if (!bar) return;
    const list = visibleBarsRef.current;
    if (list.length && list[list.length - 1].timestamp === bar.timestamp) {
      list[list.length - 1] = bar;
    } else {
      list.push(bar);
    }
    if (barSinkRef.current) {
      barSinkRef.current(bar);
      if (follow) chartRef.current?.scrollToRealTime?.(0);
    } else if (chartRef.current) {
      chartRef.current.resetData();
    }
  }, []);

  /**
   * Append multiple newly revealed candles efficiently:
   * streams individually for small steps (<= 12) or batches into a single resetData for big jumps.
   */
  const appendBars = useCallback((newBars, { follow = false } = {}) => {
    if (!Array.isArray(newBars) || !newBars.length) return;
    if (newBars.length === 1) {
      appendBar(newBars[0], { follow });
      return;
    }
    const list = visibleBarsRef.current;
    if (newBars.length <= 12 && barSinkRef.current) {
      for (const bar of newBars) {
        if (!bar) continue;
        if (list.length && list[list.length - 1].timestamp === bar.timestamp) {
          list[list.length - 1] = bar;
        } else {
          list.push(bar);
        }
        barSinkRef.current(bar);
      }
      if (follow) chartRef.current?.scrollToRealTime?.(0);
      return;
    }
    for (const bar of newBars) {
      if (!bar) continue;
      if (list.length && list[list.length - 1].timestamp === bar.timestamp) {
        list[list.length - 1] = bar;
      } else {
        list.push(bar);
      }
    }
    chartRef.current?.resetData();
    if (follow) chartRef.current?.scrollToRealTime?.(0);
  }, [appendBar]);

  /** Render interactive draft, open position, and pending order horizontal price lines with signature diffing. */
  const syncPositionLines = useCallback((lines = [], callbacks = null) => {
    const chart = chartRef.current;
    if (!chart) return;
    if (callbacks) lineCallbacksRef.current = callbacks;

    // Fast O(1) exit on bar ticks when no active lines exist
    if (lines.length === 0 && lineSigRef.current.size === 0) return;

    const existing = chart.getOverlays({ groupId: REPLAY_LINES_GROUP });
    const existingById = new Map(existing.map((o) => [o.id, o]));
    const nextIds = new Set();

    for (const line of lines) {
      const price = Number(line?.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const overlayId = `rp_line_${line.id}`;
      nextIds.add(overlayId);
      const draggable = Boolean(line.draggable);
      const zLevel = line.zLevel ?? (draggable ? 12 : 8);
      const extendData = {
        ...(line.meta || {}),
        lineId: line.id,
        label: line.label || '',
        color: line.color || '#22a06b',
        dashed: Boolean(line.dashed),
        draggable,
        clearable: Boolean(line.clearable),
      };
      const sig = `${price}|${extendData.label}|${extendData.color}|${extendData.dashed ? 1 : 0}|${draggable ? 1 : 0}|${extendData.clearable ? 1 : 0}|${extendData.currentPrice ?? ''}|${extendData.entryPrice ?? ''}|${extendData.lots ?? ''}|${extendData.slPrice ?? ''}`;

      if (existingById.has(overlayId)) {
        if (lineSigRef.current.get(overlayId) === sig) continue;
        lineSigRef.current.set(overlayId, sig);
        if (activeDragIdRef.current === overlayId) {
          chart.overrideOverlay({ id: overlayId, extendData });
        } else {
          chart.overrideOverlay({
            id: overlayId,
            lock: !draggable,
            zLevel,
            points: [{ value: price }],
            extendData,
          });
        }
      } else {
        lineSigRef.current.set(overlayId, sig);
        chart.createOverlay({
          name: 'terminalPriceLine',
          id: overlayId,
          groupId: REPLAY_LINES_GROUP,
          lock: !draggable,
          zLevel,
          points: [{ value: price }],
          extendData,
          onPressedMoveStart: ({ overlay }) => {
            activeDragIdRef.current = overlay.id;
            lineCallbacksRef.current.onDragStart?.(overlay.extendData, overlay.points[0]?.value);
          },
          onPressedMoving: ({ overlay }) => {
            lineCallbacksRef.current.onDragMove?.(overlay.extendData, overlay.points[0]?.value, overlay.id);
          },
          onPressedMoveEnd: ({ overlay }) => {
            if (activeDragIdRef.current === overlay.id) activeDragIdRef.current = null;
            lineCallbacksRef.current.onDragEnd?.(overlay.extendData, overlay.points[0]?.value, overlay.id);
          },
          onClick: ({ overlay, figure }) => {
            if (figure?.key === 'clear') {
              lineCallbacksRef.current.onClear?.(overlay.extendData);
            }
          },
        });
      }
    }

    for (const old of existing) {
      if (!nextIds.has(old.id) && old.id !== activeDragIdRef.current) {
        chart.removeOverlay({ id: old.id });
        lineSigRef.current.delete(old.id);
      }
    }
  }, []);

  /** Render lightweight entry/exit tags for closed replay trades on the chart. */
  const syncTradeMarkers = useCallback((closedTrades = [], visible = true) => {
    const chart = chartRef.current;
    if (!chart) return;
    const existing = chart.getOverlays({ groupId: REPLAY_MARKERS_GROUP });
    if (!visible || !closedTrades.length) {
      for (const o of existing) chart.removeOverlay({ id: o.id });
      return;
    }

    const recent = closedTrades.slice(-40);
    const existingById = new Map(existing.map((o) => [o.id, o]));
    const nextIds = new Set();

    for (const t of recent) {
      const entryId = `rp_m_in_${t.id}`;
      const exitId = `rp_m_out_${t.id}`;
      nextIds.add(entryId);
      nextIds.add(exitId);

      const isBuy = t.side === 'buy';
      const entryColor = isBuy ? '#22a06b' : '#e5484d';
      const exitColor = t.pnlUsd >= 0 ? '#22a06b' : '#e5484d';
      const pnlTag = `${t.pnlUsd >= 0 ? '+' : '-'}$${Math.abs(t.pnlUsd).toFixed(0)}`;

      if (!existingById.has(entryId)) {
        chart.createOverlay({
          name: 'simpleAnnotation',
          id: entryId,
          groupId: REPLAY_MARKERS_GROUP,
          lock: true,
          zLevel: 5,
          points: [{ timestamp: t.openTime, value: t.openPrice }],
          extendData: isBuy ? 'BUY' : 'SELL',
          styles: {
            line: { color: entryColor, size: 1 },
            symbol: { color: entryColor },
            rectText: { backgroundColor: entryColor, color: '#ffffff', borderRadius: 4, size: 10 },
          },
        });
      }

      if (!existingById.has(exitId)) {
        chart.createOverlay({
          name: 'simpleAnnotation',
          id: exitId,
          groupId: REPLAY_MARKERS_GROUP,
          lock: true,
          zLevel: 5,
          points: [{ timestamp: t.closeTime, value: t.closePrice }],
          extendData: `${String(t.closeReason || 'EXIT').toUpperCase()} ${pnlTag}`,
          styles: {
            line: { color: exitColor, size: 1 },
            symbol: { color: exitColor },
            rectText: { backgroundColor: exitColor, color: '#ffffff', borderRadius: 4, size: 10 },
          },
        });
      }
    }

    for (const old of existing) {
      if (!nextIds.has(old.id)) chart.removeOverlay({ id: old.id });
    }
  }, []);

  /** Convert viewport client (x, y) to candle_pane price + bar index (for SL/TP pick & Cut on Chart). */
  const pixelToCandlePoint = useCallback((clientX, clientY) => {
    const el = containerRef.current;
    const chart = chartRef.current;
    if (!el || !chart) return null;
    const rect = el.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const paneRoot = chart.getSize?.('candle_pane', 'root');
    const paneMain = chart.getSize?.('candle_pane', 'main');
    if (paneRoot && paneMain) {
      const minX = paneRoot.left + paneMain.left;
      const maxX = minX + paneMain.width;
      const minY = paneRoot.top + paneMain.top;
      const maxY = minY + paneMain.height;
      if (localX < minX || localX > maxX || localY < minY || localY > maxY) {
        return null;
      }
    }
    const pt = chart.convertFromPixel?.({ x: localX, y: localY }, { paneId: 'candle_pane', absolute: true });
    const value = Number(pt?.value);
    const dataIndex = Number.isFinite(Number(pt?.dataIndex)) ? Math.round(Number(pt.dataIndex)) : null;
    const list = visibleBarsRef.current;
    const clampedIdx = dataIndex != null && list.length
      ? Math.max(0, Math.min(dataIndex, list.length - 1))
      : null;
    return {
      x: localX,
      y: localY,
      price: Number.isFinite(value) && value > 0 ? value : null,
      dataIndex: clampedIdx,
      bar: clampedIdx != null ? list[clampedIdx] : null,
      paneMain: paneMain || null,
      paneRoot: paneRoot || null,
    };
  }, [containerRef]);

  const getVisiblePriceRange = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return { topPrice: 0, bottomPrice: 0, span: 0 };
    const paneRoot = chart.getSize?.('candle_pane', 'root');
    const paneMain = chart.getSize?.('candle_pane', 'main');
    if (!paneRoot || !paneMain || paneMain.height <= 20) return { topPrice: 0, bottomPrice: 0, span: 0 };
    const topY = paneRoot.top + paneMain.top + 8;
    const botY = paneRoot.top + paneMain.top + paneMain.height - 8;
    const hi = Number(chart.convertFromPixel?.({ y: topY }, { paneId: 'candle_pane', absolute: true })?.value);
    const lo = Number(chart.convertFromPixel?.({ y: botY }, { paneId: 'candle_pane', absolute: true })?.value);
    if (!Number.isFinite(hi) || !Number.isFinite(lo)) return { topPrice: 0, bottomPrice: 0, span: 0 };
    const topPrice = Math.max(hi, lo);
    const bottomPrice = Math.min(hi, lo);
    return { topPrice, bottomPrice, span: topPrice - bottomPrice };
  }, []);

  // ── Drawing & indicator actions ─────────────────────────────
  const startDrawing = useCallback((name) => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) {
      if (isUserOverlay(o) && o.currentStep !== -1) chart.removeOverlay({ id: o.id });
    }
    if (liveRef.current.hidden) {
      for (const o of chart.getOverlays()) {
        if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, visible: true });
      }
      setHiddenState(false);
    }
    setActiveTool(name);
    const id = chart.createOverlay({
      name,
      mode: liveRef.current.magnet ? 'weak_magnet' : 'normal',
      extendData: TEXT_TOOLS.has(name) ? 'Text' : undefined,
      ...drawingHandlers(),
    });
    if (!id) setActiveTool(null);
  }, [drawingHandlers]);

  const cancelDrawing = useCallback(() => {
    const chart = chartRef.current;
    if (chart) {
      for (const o of chart.getOverlays()) {
        if (isUserOverlay(o) && o.currentStep !== -1) chart.removeOverlay({ id: o.id });
      }
    }
    setActiveTool(null);
  }, []);

  const removeAllDrawings = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) {
      if (isUserOverlay(o)) chart.removeOverlay({ id: o.id });
    }
    setSelected(null);
  }, []);

  const removeSelected = useCallback(() => {
    if (selected) chartRef.current?.removeOverlay({ id: selected.id });
  }, [selected]);

  const setMagnet = useCallback((on) => {
    setMagnetState(on);
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) {
      if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, mode: on ? 'weak_magnet' : 'normal' });
    }
  }, []);

  const setLocked = useCallback((on) => {
    setLockedState(on);
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) {
      if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, lock: on });
    }
  }, []);

  const setHidden = useCallback((on) => {
    setHiddenState(on);
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) {
      if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, visible: !on });
    }
  }, []);

  const styleSelected = useCallback(({ color, size }) => {
    const chart = chartRef.current;
    if (!chart || !selected) return;
    const styles = {};
    if (color) {
      styles.line = { color };
      styles.arc = { color };
      styles.rect = { borderColor: color, color: `${color}22` };
      styles.polygon = { borderColor: color, color: `${color}22` };
      styles.circle = { borderColor: color, color: `${color}22` };
      styles.text = { color };
    }
    if (size) styles.line = { ...(styles.line || {}), size };
    const prev = chart.getOverlays({ id: selected.id })[0]?.styles || {};
    chart.overrideOverlay({ id: selected.id, styles: { ...prev, ...styles, line: { ...prev.line, ...styles.line } } });
  }, [selected]);

  const setSelectedNote = useCallback((noteText) => {
    const chart = chartRef.current;
    if (!chart || !selected) return;
    const raw = String(noteText ?? '');
    const overlay = chart.getOverlays({ id: selected.id })[0];
    const nextExtend = TEXT_TOOLS.has(selected.name) ? (raw || 'Text') : withDrawingNote(overlay?.extendData, raw);
    chart.overrideOverlay({ id: selected.id, extendData: nextExtend });
    setSelected((s) => (s && s.id === selected.id ? { ...s, note: raw } : s));
  }, [selected]);

  const setChartType = useCallback((type) => {
    setChartTypeState(type);
    const area = type === 'line' || type === 'area';
    chartRef.current?.setStyles({
      candle: {
        type: area ? 'area' : type,
        area: {
          backgroundColor: type === 'line'
            ? [{ offset: 0, color: 'transparent' }, { offset: 1, color: 'transparent' }]
            : undefined,
        },
      },
    });
  }, []);

  const toggleIndicator = useCallback((name) => {
    const chart = chartRef.current;
    if (!chart) return;
    if (chart.getIndicators({ name }).length) {
      chart.removeIndicator({ name });
      setIndicators((l) => l.filter((n) => n !== name));
    } else {
      const onMain = INDICATOR_PANES[name];
      chart.createIndicator({ name, ...(onMain ? { paneId: onMain } : {}) }, !!onMain);
      setIndicators((l) => [...l, name]);
    }
  }, []);

  const toggleVolume = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (chart.getIndicators({ name: 'VOL' }).length) {
      chart.removeIndicator({ name: 'VOL' });
      setShowVolume(false);
    } else {
      chart.createIndicator('VOL', false);
      setShowVolume(true);
    }
  }, []);

  const scrollToLatest = useCallback(() => {
    chartRef.current?.scrollToRealTime?.(120);
  }, []);

  return {
    ready,
    indicators,
    showVolume,
    chartType,
    activeTool,
    selected,
    magnet,
    locked,
    hidden,
    setVisibleBars,
    appendBar,
    appendBars,
    syncPositionLines,
    syncTradeMarkers,
    pixelToCandlePoint,
    getVisiblePriceRange,
    startDrawing,
    cancelDrawing,
    removeAllDrawings,
    removeSelected,
    setMagnet,
    setLocked,
    setHidden,
    styleSelected,
    setSelectedNote,
    setChartType,
    toggleIndicator,
    toggleVolume,
    scrollToLatest,
  };
}
