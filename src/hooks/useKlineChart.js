import { useCallback, useEffect, useRef, useState } from 'react';
import { dispose, init } from 'klinecharts';
import { registerCustomOverlays } from '../lib/chart/customOverlays';
import { getDrawingNoteText } from '../lib/chart/drawingNotes';
import { chartContrast, normalizeAppearance, readChartAppearance, writeChartAppearance } from '../lib/chart/chartAppearance';
import { withDrawingNote } from '../lib/chart/fibRetracement';
import { takeProfitPrice } from '../lib/chart/overlayMath';
import { candleFromTick, CANDLES_PER_REQUEST, fetchCandles, hasMoreCandleHistory, parseBinanceWsKline } from '../lib/chart/candles';
import {
  LIVE_OFFSET_RIGHT_PX,
  buildReplayFrames,
  clampReplayIndex,
  mergeReplayBars,
  nextReplayCursor,
  prependReplayHistory,
  replayCenterOffsetPx,
  shouldFollowReplayHead,
  sliceReplayBars,
} from '../lib/chart/chartReplay';
import { createLoadGeneration, loadHistoryPage, resolveReplayStart } from '../lib/chart/chartHistory';
import { effectiveChartType, guardHandlers, isReplayEngaged } from '../lib/chart/replayGuards';
import { loadMoreReplayFutureBars, loadSubCandlesWindow } from '../lib/backtestReplay/replayCandles';
import { subTimeframeCandidates } from '../lib/backtestReplay/replayTicks';
import {
  buildLayout,
  canAddDrawing,
  countStoredDrawings,
  MAX_DRAWINGS_PER_USER,
  countStoredLayouts,
  normalizeLayout,
  pickLayout,
  readLocalLayout,
  writeLocalLayout,
} from '../lib/chart/drawings';
import { chartSymbol, TIMEFRAMES, timeframe } from '../lib/chart/markets';
import { getSharedChartRelay } from '../lib/chart/relay';
import { fetchChartLayout, saveChartLayout } from '../api/chartLayouts';

const SAVE_DELAY_MS = 800;
const TEXT_TOOLS = new Set(['text', 'simpleAnnotation', 'simpleTag']);
const INDICATOR_PANES = { MA: 'candle_pane', EMA: 'candle_pane', BOLL: 'candle_pane' };
const TERMINAL_OVERLAY_GROUP = 'terminal_positions';
const MARKET_QUOTE_GROUP = 'terminal_market_quote';
const MARKET_BID_ASK_ID = 'term_market_bid_ask';
const isUserOverlay = (o) => o && o.groupId !== TERMINAL_OVERLAY_GROUP && o.groupId !== MARKET_QUOTE_GROUP;

function timeframeOf(period) {
  return TIMEFRAMES.find((t) => t.period.type === period.type && t.period.span === period.span) || timeframe();
}

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Chart styles from the app theme tokens. */
export function chartStyles(t, isDark, { showLastPriceLine = true, appearance = null, hideCandles = false } = {}) {
  const customBg = appearance?.background || null;
  const contrast = chartContrast(customBg, isDark);
  const showGrid = appearance?.showGrid !== false;
  const grid = showGrid ? (customBg ? contrast.grid : (isDark ? 'rgba(255,255,255,0.06)' : 'rgba(18,22,36,0.07)')) : 'transparent';
  const text = customBg ? contrast.muted : t.muted;
  const line = customBg ? contrast.line : t.line;
  const surface = customBg ? contrast.surface : t.surface;
  const label = customBg ? contrast.text : t.text;
  const up = appearance?.candleUp || t.good;
  const down = appearance?.candleDown || t.bad;
  const axis = { axisLine: { color: line }, tickLine: { color: line }, tickText: { color: text, family: t.font } };
  return {
    grid: { horizontal: { color: grid }, vertical: { color: grid } },
    candle: {
      bar: {
        upColor: hideCandles ? 'transparent' : up, downColor: hideCandles ? 'transparent' : down, noChangeColor: hideCandles ? 'transparent' : text,
        upBorderColor: hideCandles ? 'transparent' : up, downBorderColor: hideCandles ? 'transparent' : down, noChangeBorderColor: hideCandles ? 'transparent' : text,
        upWickColor: hideCandles ? 'transparent' : up, downWickColor: hideCandles ? 'transparent' : down, noChangeWickColor: hideCandles ? 'transparent' : text,
      },
      area: { lineColor: t.accent, backgroundColor: [{ offset: 0, color: `${t.accent}00` }, { offset: 1, color: `${t.accent}55` }] },
      priceMark: { last: { show: showLastPriceLine } },
      tooltip: { showRule: 'none', text: { color: text, family: t.font } },
    },
    // Hide VOL/MA/RSI legend text in the pane — it stacks on itself and covers the bars.
    indicator: { tooltip: { showRule: 'none', text: { color: text, family: t.font } } },
    xAxis: axis,
    yAxis: axis,
    separator: { color: line },
    crosshair: {
      horizontal: { line: { color: text }, text: { backgroundColor: surface, color: label, borderColor: line } },
      vertical: { line: { color: text }, text: { backgroundColor: surface, color: label, borderColor: line } },
    },
    overlay: {
      point: { color: t.accent, borderColor: t.accent, activeColor: t.accent, activeBorderColor: `${t.accent}55` },
      line: { color: t.accent },
      rect: { color: `${t.accent}22`, borderColor: t.accent },
      polygon: { color: `${t.accent}22`, borderColor: t.accent },
      circle: { color: `${t.accent}22`, borderColor: t.accent },
      arc: { color: t.accent },
      text: { color: t.text, family: t.font },
    },
  };
}

/**
 * KLineChart wrapper: candles, indicators, drawings and their persistence.
 * Drawings are saved per user and per symbol (time + price points, so every timeframe shows
 * them): debounced after each change, flushed on symbol change / hide / unmount, kept in
 * localStorage always and synced to Supabase when the table exists.
 */
export default function useKlineChart({ containerRef, symbolId, tfId, userId, tokens, isDark, planLimits = null }) {
  const chartRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState('idle'); // idle | saving | saved | local | error
  const [indicators, setIndicators] = useState([]);
  const [showVolume, setShowVolume] = useState(false);
  const [chartType, setChartTypeState] = useState('candle_solid');
  const [activeTool, setActiveTool] = useState(null);
  const [selected, setSelected] = useState(null); // { id, name, note, editTick }
  const [magnet, setMagnetState] = useState(false);
  const [locked, setLockedState] = useState(false);
  const [hidden, setHiddenState] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const [appearance, setAppearanceState] = useState(() => readChartAppearance(storage(), userId));

  useEffect(() => {
    setAppearanceState(readChartAppearance(storage(), userId));
  }, [userId]);
  /** A plan limit (symbols with saved drawings, indicators per chart) stopped the last action. */
  const [planNotice, setPlanNotice] = useState('');
  /** idle | connecting | live | offline — relay WebSocket for FX/metals/indices. */
  const [feedStatus, setFeedStatus] = useState('idle');
  /** Live market bid/ask from chart relay or Binance bookTicker (fallback when MT5 isn't unlocked). */
  const [relayQuote, setRelayQuote] = useState(null);
  const [replay, setReplay] = useState({ phase: 'live', cursorTs: null, atEnd: false, barCount: 0 });

  // Live values for callbacks created once.
  const live = useRef({});
  live.current = { symbolId, tfId, userId, magnet, locked, hidden, indicators, planLimits };
  const session = useRef({ symbol: null, epoch: 0, dataReady: false, layout: null, applied: false });
  const saveTimer = useRef(null);
  const busy = useRef(false); // true while overlays are being created/removed by code, not the user
  const liveFeedCleanupRef = useRef(null);
  const liveBarSinkRef = useRef(null); // { symbolId, tfMs, callback } — KLineChart v10 subscribeBar sink
  const lastBarRef = useRef(null);
  const replayRef = useRef({ phase: 'live', bars: [], cursor: 0, cut: false });
  const loadGenRef = useRef(null);
  if (!loadGenRef.current) loadGenRef.current = createLoadGeneration();
  const replayFollowRef = useRef(true);
  const replaySubsRef = useRef({ key: '', bars: [], coveredTo: 0, loading: false });
  const activeDragIdRef = useRef(null);
  const terminalCallbacksRef = useRef({});
  const showLastPriceLineRef = useRef(true);

  const writeRemote = useCallback(async (symbol, layout, savedAt, keepalive) => {
    try {
      const ok = await saveChartLayout(symbol, layout, savedAt, { keepalive });
      if (session.current.symbol === symbol) setStatus(ok ? 'saved' : 'local');
    } catch (err) {
      if (session.current.symbol !== symbol) return;
      if (err?.planLimit) {
        // Kept in this browser only; the server refused it for the plan.
        setPlanNotice(err.message);
        setStatus('local');
      } else {
        setStatus('error');
      }
    }
  }, []);

  /** Save the current drawings now: local copy first, then Supabase. */
  const flush = useCallback((keepalive = false) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const chart = chartRef.current;
    const s = session.current;
    if (!chart || !s.applied || !s.symbol) return;
    const { locked: lk, hidden: hd, indicators: inds } = live.current;
    // Global lock / hide are session toggles, never stored on the drawings.
    // Live MT5 position/order overlays live in TERMINAL_OVERLAY_GROUP and are never persisted.
    const overlays = chart.getOverlays()
      .filter(isUserOverlay)
      .map((o) => ({ ...o, lock: lk ? false : o.lock, visible: hd ? true : o.visible }));
    const indicatorList = chart.getIndicators().filter((i) => inds.includes(i.name));
    const layout = buildLayout({ overlays, indicators: indicatorList });
    const now = Date.now();
    writeLocalLayout(storage(), live.current.userId, s.symbol, layout, now);
    setStatus('saving');
    writeRemote(s.symbol, layout, now, keepalive);
  }, [writeRemote]);

  const scheduleSave = useCallback(() => {
    if (busy.current || !session.current.applied) return;
    setStatus('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flush(), SAVE_DELAY_MS);
  }, [flush]);

  const handlers = useCallback(
    () => ({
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
        scheduleSave();
      },
      onPressedMoveEnd: () => scheduleSave(),
      onRemoved: ({ overlay }) => {
        setSelected((s) => (s?.id === overlay.id ? null : s));
        scheduleSave();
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
    }),
    [scheduleSave],
  );

  const addIndicatorToChart = useCallback((name, calcParams) => {
    const chart = chartRef.current;
    if (!chart || chart.getIndicators({ name }).length) return;
    const onMain = INDICATOR_PANES[name];
    chart.createIndicator({ name, ...(calcParams ? { calcParams } : {}), ...(onMain ? { paneId: onMain } : {}) }, !!onMain);
  }, []);

  /** Both the candles and the saved layout are ready: put the drawings on the chart. */
  const tryApply = useCallback(() => {
    const chart = chartRef.current;
    const s = session.current;
    if (!chart || s.applied || !s.dataReady || !s.layout) return;
    s.applied = true;
    busy.current = true;
    try {
      const names = [];
      for (const ind of s.layout.indicators) {
        addIndicatorToChart(ind.name, ind.calcParams);
        names.push(ind.name);
      }
      setIndicators(names);
      for (const d of s.layout.drawings) {
        chart.createOverlay({
          name: d.name,
          points: d.points,
          styles: d.styles,
          lock: live.current.locked ? true : !!d.lock,
          visible: live.current.hidden ? false : d.visible !== false,
          extendData: d.extendData,
          ...handlers(),
        });
      }
    } finally {
      busy.current = false;
    }
    setStatus('saved');
  }, [addIndicatorToChart, handlers]);

  // Create the chart once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    registerCustomOverlays();
    const chart = init(el, { styles: chartStyles(tokens, isDark, { appearance }) });
    if (!chart) return undefined;
    chartRef.current = chart;
    const onReplayUserScroll = () => {
      if (replayRef.current.cut) replayFollowRef.current = false;
    };
    chart.subscribeAction?.('onScroll', onReplayUserScroll);
    chart.setDataLoader({
      getBars: async ({ type, timestamp, symbol, period, callback }) => {
        const tf = timeframeOf(period);
        const generation = loadGenRef.current;
        // Every data reset (symbol, timeframe, replay start or exit) begins with an 'init' load.
        const token = type === 'init' ? generation.next() : generation.current();
        const isCurrent = () => generation.isCurrent(token) && symbol.ticker === live.current.symbolId;
        const replayState = replayRef.current;
        // Sample data has no real history limit; cap scrolling back to keep it light.
        const provider = chartSymbol(symbol.ticker).provider;
        const canPage = provider === 'binance' || provider === 'relay';

        const loadOlder = async () => {
          const page = await loadHistoryPage(
            () => fetchCandles(symbol.ticker, tf.id, { beforeTs: timestamp, count: CANDLES_PER_REQUEST, throwOnError: true }),
            { isCurrent },
          );
          // Keep scroll-back armed; the next scroll to the left edge tries again.
          if (page.status === 'failed') callback([], { forward: true, backward: false });
          return page.status === 'ok' ? page.rows : null;
        };

        if (replayState.cut) {
          try {
            if (type === 'init') {
              const visible = sliceReplayBars(replayState.bars, replayState.cursor);
              lastBarRef.current = visible[visible.length - 1] || null;
              callback(visible, {
                forward: visible.length > 0,
                backward: false,
              });
            } else if (type === 'forward') {
              const rows = await loadOlder();
              if (!rows) return;
              const firstTs = replayRef.current.bars[0]?.timestamp;
              const older = firstTs == null ? rows : rows.filter((row) => row.timestamp < firstTs);
              if (older.length) {
                const merged = prependReplayHistory(replayRef.current.bars, older, replayRef.current.cursor);
                replayRef.current = { ...replayRef.current, bars: merged.bars, cursor: merged.cursor };
                setReplay({
                  phase: replayRef.current.phase,
                  cursorTs: merged.bars[merged.cursor]?.timestamp ?? null,
                  atEnd: merged.cursor >= merged.bars.length - 1,
                  barCount: merged.bars.length,
                });
              }
              callback(older, {
                forward: hasMoreCandleHistory(rows, CANDLES_PER_REQUEST) && canPage,
                backward: false,
              });
            } else {
              callback([], { forward: false, backward: false });
            }
          } catch (e) {
            if (!isCurrent()) return;
            setLoadError(e?.message || 'Could not load market data');
            callback([], false);
          }
          if (type === 'init' && isCurrent()) {
            session.current.dataReady = true;
            tryApply();
          }
          return;
        }
        try {
          let rows;
          if (type === 'forward') {
            rows = await loadOlder();
            if (!rows) return;
          } else {
            rows = await fetchCandles(symbol.ticker, tf.id, { count: CANDLES_PER_REQUEST });
            if (!isCurrent()) return;
          }
          setLoadError('');
          if (type === 'init' && rows.length) {
            lastBarRef.current = rows[rows.length - 1];
          }
          callback(rows, {
            forward: hasMoreCandleHistory(rows, CANDLES_PER_REQUEST) && canPage,
            backward: false,
          });
        } catch (e) {
          if (!isCurrent()) return;
          setLoadError(e?.message || 'Could not load market data');
          callback([], false);
        }
        if (type === 'init' && isCurrent()) {
          session.current.dataReady = true;
          tryApply();
        }
      },
      subscribeBar: ({ symbol, period, callback }) => {
        liveFeedCleanupRef.current?.();
        liveFeedCleanupRef.current = null;
        const sym = chartSymbol(symbol.ticker);
        const tf = timeframeOf(period);
        liveBarSinkRef.current = { symbolId: sym.id, tfMs: tf.ms, callback };

        if (sym.provider === 'relay') {
          const relay = getSharedChartRelay();
          setFeedStatus(relay.getStatus() === 'live' ? 'live' : 'connecting');
          relay.connect?.();
          const statusTimer = window.setInterval(() => {
            const s = relay.getStatus();
            setFeedStatus(s === 'live' ? 'live' : s === 'connecting' ? 'connecting' : 'offline');
          }, 1500);
          const unsubTick = relay.subscribe(sym.id, (tick) => {
            if (live.current.symbolId !== tick.symbol) return;
            if (tick.bid > 0 && tick.ask > 0) {
              setRelayQuote({ symbol: tick.symbol, bid: tick.bid, ask: tick.ask });
            }
            if (replayRef.current.cut) return;
            const list = chart.getDataList?.() || [];
            const prev = lastBarRef.current || list[list.length - 1] || null;
            if (prev && tick.ts < prev.timestamp) return;
            const nextBar = candleFromTick(prev, tick.price, tick.ts, tf.ms);
            lastBarRef.current = nextBar;
            callback(nextBar);
            setFeedStatus('live');
          });
          liveFeedCleanupRef.current = () => {
            unsubTick();
            window.clearInterval(statusTimer);
          };
          return;
        }

        if (sym.provider === 'binance') {
          let closed = false;
          let ws = null;
          let retryTimer = null;
          const lower = sym.id.toLowerCase();
          const streamUrl = `wss://stream.binance.com:9443/stream?streams=${lower}@kline_${tf.binance}/${lower}@bookTicker`;
          const connectBinance = () => {
            if (closed) return;
            setFeedStatus('connecting');
            try {
              ws = new WebSocket(streamUrl);
            } catch {
              setFeedStatus('offline');
              return;
            }
            ws.onopen = () => {
              if (!closed) setFeedStatus('live');
            };
            ws.onmessage = (ev) => {
              if (closed || live.current.symbolId !== sym.id) return;
              let raw = null;
              try {
                raw = JSON.parse(String(ev.data));
              } catch {
                return;
              }
              const msg = raw?.data || raw;
              if (msg && msg.b != null && msg.a != null && !msg.k) {
                const bid = Number(msg.b);
                const ask = Number(msg.a);
                if (Number.isFinite(bid) && bid > 0 && Number.isFinite(ask) && ask > 0) {
                  setRelayQuote({ symbol: sym.id, bid, ask });
                }
                return;
              }
              const bar = parseBinanceWsKline(msg);
              if (!bar) return;
              if (replayRef.current.cut) return;
              lastBarRef.current = bar;
              callback(bar);
              setFeedStatus('live');
            };
            ws.onclose = () => {
              ws = null;
              if (!closed) {
                setFeedStatus('offline');
                retryTimer = window.setTimeout(connectBinance, 2500);
              }
            };
            ws.onerror = () => {
              try {
                ws?.close();
              } catch {
                /* ignore */
              }
            };
          };
          connectBinance();
          liveFeedCleanupRef.current = () => {
            closed = true;
            window.clearTimeout(retryTimer);
            try {
              ws?.close();
            } catch {
              /* ignore */
            }
          };
          return;
        }

        setFeedStatus('idle');
      },
      unsubscribeBar: () => {
        liveFeedCleanupRef.current?.();
        liveFeedCleanupRef.current = null;
        liveBarSinkRef.current = null;
        lastBarRef.current = null;
      },
    });
    setReady(true);
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      loadGenRef.current.next();
      liveFeedCleanupRef.current?.();
      liveFeedCleanupRef.current = null;
      liveBarSinkRef.current = null;
      chart.unsubscribeAction?.('onScroll', onReplayUserScroll);
      ro.disconnect();
      flush(true);
      dispose(el);
      chartRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Symbol: save the old one, load the new one's drawings + candles.
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart) return undefined;
    flush();
    busy.current = true;
    chart.removeOverlay();
    for (const n of Object.keys(INDICATOR_PANES).concat(['RSI', 'MACD'])) chart.removeIndicator({ name: n });
    busy.current = false;
    setIndicators([]);
    setSelected(null);
    setActiveTool(null);
    const epoch = session.current.epoch + 1;
    session.current = { symbol: symbolId, epoch, dataReady: false, layout: null, applied: false };
    lastBarRef.current = null;
    activeDragIdRef.current = null;
    if (replayRef.current.cut) chart.setOffsetRightDistance?.(LIVE_OFFSET_RIGHT_PX);
    replayRef.current = { phase: 'live', bars: [], cursor: 0, cut: false };
    replayFollowRef.current = true;
    setReplay({ phase: 'live', cursorTs: null, atEnd: false, barCount: 0 });
    setRelayQuote(null);
    setStatus('idle');
    const sym = chartSymbol(symbolId);
    chart.setPeriod(timeframe(tfId).period);
    chart.setSymbol({ ticker: sym.id, pricePrecision: sym.decimals, volumePrecision: 0 });

    const local = readLocalLayout(storage(), userId, symbolId);
    // Local copy shows immediately; the server copy replaces it only if newer.
    session.current.layout = pickLayout(local, null).layout;
    let cancelled = false;
    fetchChartLayout(symbolId)
      .catch(() => null)
      .then((remote) => {
        if (cancelled || session.current.epoch !== epoch) return;
        if (!session.current.applied) {
          session.current.layout = normalizeLayout(pickLayout(local, remote).layout);
          tryApply();
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, symbolId, userId]);

  // Timeframe: same drawings, new candles.
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart) return;
    const p = timeframe(tfId).period;
    const cur = chart.getPeriod();
    if (!cur || cur.type !== p.type || cur.span !== p.span) {
      lastBarRef.current = null;
      if (replayRef.current.cut) chart.setOffsetRightDistance?.(LIVE_OFFSET_RIGHT_PX);
      replayRef.current = { phase: 'live', bars: [], cursor: 0, cut: false };
      replayFollowRef.current = true;
      setReplay({ phase: 'live', cursorTs: null, atEnd: false, barCount: 0 });
      chart.setPeriod(p);
    }
  }, [ready, tfId]);

  /** Optional live broker tick push (e.g. from unlocked MT5 Trade Terminal when relay is offline). */
  const pushLiveTick = useCallback((tickSymbol, price, ts = Date.now()) => {
    const sink = liveBarSinkRef.current;
    const chart = chartRef.current;
    const numPrice = Number(price);
    if (!sink || !chart || !Number.isFinite(numPrice) || numPrice <= 0) return;
    if (sink.symbolId !== tickSymbol) return;
    if (replayRef.current.cut) return;
    const list = chart.getDataList?.() || [];
    const prev = lastBarRef.current || list[list.length - 1] || null;
    if (prev && ts < prev.timestamp) return;
    const nextBar = candleFromTick(prev, numPrice, ts, sink.tfMs);
    lastBarRef.current = nextBar;
    sink.callback(nextBar);
  }, []);

  // Theme.
  const hideCandles = effectiveChartType(chartType, replay.phase) === 'footprint';
  useEffect(() => {
    chartRef.current?.setStyles(chartStyles(tokens, isDark, { showLastPriceLine: showLastPriceLineRef.current, appearance, hideCandles }));
  }, [tokens, isDark, ready, appearance, hideCandles]);

  // Flush when the tab hides or closes; Delete removes the selected drawing; Esc cancels drawing.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush(true);
    };
    const onPageHide = () => flush(true);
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
        for (const o of chart.getOverlays()) if (isUserOverlay(o) && o.currentStep !== -1) chart.removeOverlay({ id: o.id });
        setActiveTool(null);
      }
    };
    const onReleaseDrag = () => {
      activeDragIdRef.current = null;
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', onReleaseDrag);
    window.addEventListener('blur', onReleaseDrag);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', onReleaseDrag);
      window.removeEventListener('blur', onReleaseDrag);
    };
  }, [flush]);

  // ── Actions ────────────────────────────────────────────────
  const startDrawing = useCallback(
    (name) => {
      const chart = chartRef.current;
      if (!chart || !session.current.applied) return;
      for (const o of chart.getOverlays()) if (isUserOverlay(o) && o.currentStep !== -1) chart.removeOverlay({ id: o.id });
      const here = chart.getOverlays().filter(isUserOverlay).length;
      const elsewhere = countStoredDrawings(storage(), live.current.userId, session.current.symbol);
      if (!canAddDrawing(here, elsewhere)) {
        setLimitHit(true);
        return;
      }
      setLimitHit(false);
      // The plan saves drawings on a limited number of symbols; this chart would be one more.
      const layoutLimit = live.current.planLimits?.layouts ?? null;
      if (layoutLimit !== null && here === 0
          && countStoredLayouts(storage(), live.current.userId, session.current.symbol) >= layoutLimit) {
        setPlanNotice(`Your plan saves drawings on ${layoutLimit} symbol${layoutLimit === 1 ? '' : 's'}. Upgrade to save more.`);
        return;
      }
      setPlanNotice('');
      if (live.current.hidden) {
        for (const o of chart.getOverlays()) if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, visible: true });
        setHiddenState(false);
      }
      setActiveTool(name);
      const id = chart.createOverlay({
        name,
        mode: live.current.magnet ? 'weak_magnet' : 'normal',
        extendData: TEXT_TOOLS.has(name) ? 'Text' : undefined,
        ...handlers(),
      });
      // An unknown tool name returns null: do not leave the toolbar waiting for clicks.
      if (!id) setActiveTool(null);
    },
    [handlers],
  );

  const cancelDrawing = useCallback(() => {
    const chart = chartRef.current;
    if (chart) for (const o of chart.getOverlays()) if (isUserOverlay(o) && o.currentStep !== -1) chart.removeOverlay({ id: o.id });
    setActiveTool(null);
  }, []);

  const removeAll = useCallback(() => {
    const chart = chartRef.current;
    if (chart) {
      for (const o of chart.getOverlays()) if (isUserOverlay(o)) chart.removeOverlay({ id: o.id });
    }
    setSelected(null);
    scheduleSave();
  }, [scheduleSave]);

  const removeSelected = useCallback(() => {
    if (selected) chartRef.current?.removeOverlay({ id: selected.id });
  }, [selected]);

  const setMagnet = useCallback((on) => {
    setMagnetState(on);
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, mode: on ? 'weak_magnet' : 'normal' });
  }, []);

  const setLocked = useCallback((on) => {
    setLockedState(on);
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, lock: on });
  }, []);

  const setHidden = useCallback((on) => {
    setHiddenState(on);
    const chart = chartRef.current;
    if (!chart) return;
    for (const o of chart.getOverlays()) if (isUserOverlay(o)) chart.overrideOverlay({ id: o.id, visible: !on });
  }, []);

  /** Render live & draft MT5 Entry/SL/TP interactive horizontal lines without touching saved drawings. */
  const syncPositionLines = useCallback((lines = [], callbacks = null) => {
    const chart = chartRef.current;
    if (!chart) return;
    const isBlocked = () => isReplayEngaged(replayRef.current.phase);
    if (callbacks) terminalCallbacksRef.current = guardHandlers(callbacks, isBlocked);
    const shown = isBlocked() ? [] : lines;
    // A line removed mid-drag must not linger.
    if (isBlocked()) activeDragIdRef.current = null;
    busy.current = true;
    try {
      const existing = chart.getOverlays({ groupId: TERMINAL_OVERLAY_GROUP });
      const existingById = new Map(existing.map((o) => [o.id, o]));
      const nextIds = new Set();

      for (const line of shown) {
        const price = Number(line?.price);
        if (!Number.isFinite(price) || price <= 0) continue;
        const overlayId = `term_${line.id}`;
        nextIds.add(overlayId);
        const draggable = Boolean(line.draggable);
        const hasEntryActions = line.meta?.kind === 'pos_entry' && (!line.meta?.hasSl || !line.meta?.hasTp);
        const lockLine = !(draggable || hasEntryActions);
        const zLevel = line.zLevel ?? (draggable ? 12 : 8);
        const extendData = {
          ...(line.meta || {}),
          ...(line.meta?.kind === 'pos_entry' ? { entryPrice: price } : {}),
          lineId: line.id,
          label: line.label || '',
          color: line.color || '#22a06b',
          dashed: Boolean(line.dashed),
          draggable,
          clearable: Boolean(line.clearable),
        };

        if (existingById.has(overlayId)) {
          if (activeDragIdRef.current === overlayId) {
            // Preserve live drag point coordinates while updating computed labels/P&L
            chart.overrideOverlay({ id: overlayId, extendData });
          } else {
            chart.overrideOverlay({
              id: overlayId,
              lock: lockLine,
              zLevel,
              points: [{ value: price }],
              extendData,
            });
          }
        } else {
          chart.createOverlay({
            name: 'terminalPriceLine',
            id: overlayId,
            groupId: TERMINAL_OVERLAY_GROUP,
            lock: lockLine,
            zLevel,
            points: [{ value: price }],
            extendData,
            onPressedMoveStart: ({ overlay, figure, x, y }) => {
              const key = figure?.key;
              if (key === 'add_sl' || key === 'add_tp') {
                activeDragIdRef.current = overlay.id;
                const entryP = Number(overlay.extendData?.entryPrice);
                if (Number.isFinite(entryP) && entryP > 0) overlay.points[0].value = entryP;
                terminalCallbacksRef.current.onEntryHandleStart?.(key, overlay.extendData, { x, y });
                return;
              }
              activeDragIdRef.current = overlay.id;
              terminalCallbacksRef.current.onDragStart?.(overlay.extendData, overlay.points[0]?.value);
            },
            onPressedMoving: ({ overlay, figure, x, y }) => {
              const key = figure?.key;
              if (key === 'add_sl' || key === 'add_tp') {
                const entryP = Number(overlay.extendData?.entryPrice);
                if (Number.isFinite(entryP) && entryP > 0) overlay.points[0].value = entryP;
                terminalCallbacksRef.current.onEntryHandleMove?.(key, overlay.extendData, { x, y });
                return;
              }
              terminalCallbacksRef.current.onDragMove?.(overlay.extendData, overlay.points[0]?.value, overlay.id);
            },
            onPressedMoveEnd: ({ overlay, figure, x, y }) => {
              if (activeDragIdRef.current === overlay.id) activeDragIdRef.current = null;
              const key = figure?.key;
              if (key === 'add_sl' || key === 'add_tp') {
                const entryP = Number(overlay.extendData?.entryPrice);
                if (Number.isFinite(entryP) && entryP > 0) {
                  overlay.points[0].value = entryP;
                  chart.overrideOverlay({ id: overlay.id, points: [{ value: entryP }] });
                }
                terminalCallbacksRef.current.onEntryHandleEnd?.(key, overlay.extendData, { x, y });
                return;
              }
              terminalCallbacksRef.current.onDragEnd?.(overlay.extendData, overlay.points[0]?.value, overlay.id);
            },
            onClick: ({ overlay, figure }) => {
              const key = figure?.key;
              if (key === 'clear') {
                terminalCallbacksRef.current.onAction?.(key, overlay.extendData, overlay.points[0]?.value);
              }
            },
          });
        }
      }

      for (const old of existing) {
        if (!nextIds.has(old.id) && old.id !== activeDragIdRef.current) {
          chart.removeOverlay({ id: old.id });
        }
      }
    } finally {
      busy.current = false;
    }
  }, []);

  /** Render live market Ask & Bid lines (and hide KLineChart's duplicate single last-price line while active). */
  const syncMarketBidAsk = useCallback((quote) => {
    const chart = chartRef.current;
    if (!chart) return;
    const { bid, ask, digits = 2 } = (!isReplayEngaged(replayRef.current.phase) && quote) || {};
    const b = Number(bid);
    const a = Number(ask);
    const valid = Number.isFinite(b) && b > 0 && Number.isFinite(a) && a > 0;
    const wantDefaultLast = !valid;

    if (showLastPriceLineRef.current !== wantDefaultLast) {
      showLastPriceLineRef.current = wantDefaultLast;
      chart.setStyles({ candle: { priceMark: { last: { show: wantDefaultLast } } } });
    }

    busy.current = true;
    try {
      if (!valid) {
        chart.removeOverlay({ id: MARKET_BID_ASK_ID });
        return;
      }
      const existing = chart.getOverlays({ id: MARKET_BID_ASK_ID });
      const points = [{ value: a }, { value: b }];
      const extendData = { digits };
      if (existing.length) {
        chart.overrideOverlay({ id: MARKET_BID_ASK_ID, points, extendData });
      } else {
        chart.createOverlay({
          name: 'marketBidAsk',
          id: MARKET_BID_ASK_ID,
          groupId: MARKET_QUOTE_GROUP,
          lock: true,
          zLevel: 4,
          points,
          extendData,
        });
      }
    } finally {
      busy.current = false;
    }
  }, []);

  /** Immediately snap a terminal price line back to a specific price (e.g. after cancel/reject). */
  const resetTerminalLinePrice = useCallback((lineId, price) => {
    const chart = chartRef.current;
    const p = Number(price);
    if (!chart || !lineId || !Number.isFinite(p) || p <= 0) return;
    const overlayId = `term_${lineId}`;
    if (activeDragIdRef.current === overlayId) activeDragIdRef.current = null;
    chart.overrideOverlay({ id: overlayId, points: [{ value: p }] });
  }, []);

  /** Convert chart-local (x, y) inside candle_pane to price, or null if outside candle area. */
  const localToCandlePrice = useCallback((localX, localY, { clampY = false } = {}) => {
    const chart = chartRef.current;
    if (!chart || !Number.isFinite(localX) || !Number.isFinite(localY)) return null;
    const paneRoot = chart.getSize?.('candle_pane', 'root');
    const paneMain = chart.getSize?.('candle_pane', 'main');
    let y = localY;
    if (paneRoot && paneMain) {
      const minX = paneRoot.left + paneMain.left;
      const maxX = minX + paneMain.width;
      const minY = paneRoot.top + paneMain.top;
      const maxY = minY + paneMain.height;
      if (clampY) {
        y = Math.max(minY + 2, Math.min(maxY - 2, localY));
      } else if (localX < minX || localX > maxX || localY < minY || localY > maxY) {
        return null;
      }
    }
    const pt = chart.convertFromPixel?.({ x: localX, y }, { paneId: 'candle_pane', absolute: true });
    const value = Number(pt?.value);
    if (!Number.isFinite(value) || value <= 0) return null;
    return {
      price: value,
      x: localX,
      y,
      paneMain: paneMain || null,
      paneRoot: paneRoot || null,
    };
  }, []);

  /** Convert viewport client (x, y) to candle_pane price, returning null if outside the candle area. */
  const pixelToCandlePrice = useCallback((clientX, clientY) => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return localToCandlePrice(clientX - rect.left, clientY - rect.top);
  }, [containerRef, localToCandlePrice]);

  /** Visible top/bottom price range of the candle pane (for smart 1-click SL/TP placement). */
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

  const styleSelected = useCallback(
    ({ color, size }) => {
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
      scheduleSave();
    },
    [selected, scheduleSave],
  );

  const setSelectedNote = useCallback(
    (noteText) => {
      const chart = chartRef.current;
      if (!chart || !selected) return;
      const raw = String(noteText ?? '');
      const overlay = chart.getOverlays({ id: selected.id })[0];
      const nextExtend = TEXT_TOOLS.has(selected.name)
        ? (raw || 'Text')
        : withDrawingNote(overlay?.extendData, raw);
      chart.overrideOverlay({ id: selected.id, extendData: nextExtend });
      setSelected((s) => (s && s.id === selected.id ? { ...s, note: raw } : s));
      scheduleSave();
    },
    [selected, scheduleSave],
  );

  const publishReplay = useCallback((next) => {
    const entering = isReplayEngaged(next.phase) && !isReplayEngaged(replayRef.current.phase);
    replayRef.current = next;
    if (entering) {
      syncPositionLines([]);
      syncMarketBidAsk();
    }
    const bar = next.bars[next.cursor];
    setReplay({
      phase: next.phase,
      cursorTs: bar?.timestamp ?? null,
      atEnd: next.cut && next.cursor >= next.bars.length - 1,
      barCount: next.bars.length,
    });
  }, [syncPositionLines, syncMarketBidAsk]);

  /** Replay phase right now, ahead of the next render. */
  const getReplayPhase = useCallback(() => replayRef.current.phase, []);

  const placeReplayHead = useCallback((chart, { force = false } = {}) => {
    if (!chart) return;
    const apply = () => {
      if (chartRef.current !== chart || !replayRef.current.cut) return true;
      const list = chart.getDataList?.() || [];
      if (!list.length) return false;
      const range = chart.getVisibleRange?.() || {};
      const follow = force || shouldFollowReplayHead({
        follow: replayFollowRef.current,
        lastIndex: list.length - 1,
        visibleFrom: range.from,
        visibleTo: range.to,
      });
      if (!follow) return true;
      replayFollowRef.current = true;
      const width = chart.getSize?.('candle_pane', 'main')?.width || containerRef.current?.clientWidth || 0;
      const halfBar = chart.getBarSpace?.()?.halfBar || 0;
      chart.setOffsetRightDistance?.(Math.max(0, replayCenterOffsetPx(width) - halfBar));
      return true;
    };
    let tries = 0;
    const waitForBars = () => {
      if (apply() || tries >= 24) return;
      tries += 1;
      window.setTimeout(waitForBars, 16);
    };
    // The replay loader fills synchronously, so place the head right away.
    waitForBars();
  }, [containerRef]);

  const armReplayFollow = useCallback(() => {
    const chart = chartRef.current;
    if (!chart || !replayRef.current.cut) return;
    replayFollowRef.current = true;
    placeReplayHead(chart, { force: true });
  }, [placeReplayHead]);

  const startReplaySelect = useCallback(() => {
    const chart = chartRef.current;
    if (replayRef.current.cut && replayRef.current.bars.length) {
      publishReplay({ ...replayRef.current, phase: 'select' });
      return true;
    }
    const list = chart?.getDataList?.() || [];
    if (!list.length) return false;
    publishReplay({ phase: 'select', bars: list.slice(), cursor: list.length - 1, cut: false });
    return true;
  }, [publishReplay]);

  const cancelReplaySelect = useCallback(() => {
    if (replayRef.current.phase !== 'select') return;
    if (replayRef.current.cut) {
      publishReplay({ ...replayRef.current, phase: 'active' });
      return;
    }
    publishReplay({ phase: 'live', bars: [], cursor: 0, cut: false });
  }, [publishReplay]);

  /** Load real lower-timeframe candles ahead of the cursor, in the background. */
  const prefetchReplaySubs = useCallback(() => {
    const { bars, cursor } = replayRef.current;
    const { symbolId, tfId } = live.current;
    const next = bars[cursor + 1];
    const subTfId = subTimeframeCandidates(tfId)[0];
    if (!next || !subTfId) return;
    const key = `${symbolId}:${tfId}`;
    let subs = replaySubsRef.current;
    if (subs.key !== key) {
      subs = { key, bars: [], coveredTo: 0, loading: false };
      replaySubsRef.current = subs;
    }
    const tfMs = timeframe(tfId).ms;
    const ahead = bars[Math.min(bars.length - 1, cursor + 5)];
    if (subs.loading || subs.coveredTo >= ahead.timestamp + tfMs) return;
    // Stay inside one 900-candle request so the window is fully covered.
    const span = Math.max(1, Math.floor((800 * timeframe(subTfId).ms) / tfMs));
    const end = bars[Math.min(bars.length - 1, cursor + span)];
    const toTs = end.timestamp + tfMs;
    subs.loading = true;
    void loadSubCandlesWindow({ symbolId, parentTfId: tfId, fromTs: next.timestamp, toTs })
      .then((res) => {
        subs.bars = res.bars || [];
      })
      .catch(() => {})
      .finally(() => {
        subs.coveredTo = toTs;
        subs.loading = false;
      });
  }, []);

  const startReplayAtIndex = useCallback((index) => {
    const chart = chartRef.current;
    const source = (replayRef.current.cut ? replayRef.current.bars : (chart?.getDataList?.() || [])).slice();
    const cursor = clampReplayIndex(source, index);
    if (!chart || cursor < 0) return false;
    publishReplay({ phase: 'active', bars: source, cursor, cut: true });
    lastBarRef.current = source[cursor];
    replayFollowRef.current = true;
    replaySubsRef.current = { key: '', bars: [], coveredTo: 0, loading: false };
    prefetchReplaySubs();
    chart.resetData();
    placeReplayHead(chart, { force: true });
    return true;
  }, [placeReplayHead, prefetchReplaySubs, publishReplay]);

  /** Resolves false when there is nothing to replay; throws when the date can't be reached. */
  const startReplayAtTime = useCallback(async (timestamp) => {
    const chart = chartRef.current;
    const ts = Number(timestamp);
    if (!chart || !Number.isFinite(ts)) return false;
    const generation = loadGenRef.current;
    const token = generation.current();
    const { symbolId: sym, tfId: tf } = live.current;
    const start = await resolveReplayStart({
      bars: replayRef.current.bars.length ? replayRef.current.bars : (chart.getDataList?.() || []),
      targetTs: ts,
      fetchOlder: (beforeTs) => fetchCandles(sym, tf, { beforeTs, count: CANDLES_PER_REQUEST, throwOnError: true }),
      isCurrent: () => generation.isCurrent(token) && chartRef.current === chart,
    });
    if (!start) return false;
    const { bars, cursor } = start;
    publishReplay({ phase: 'active', bars, cursor, cut: true });
    lastBarRef.current = bars[cursor];
    replayFollowRef.current = true;
    replaySubsRef.current = { key: '', bars: [], coveredTo: 0, loading: false };
    prefetchReplaySubs();
    chart.resetData();
    placeReplayHead(chart, { force: true });
    return true;
  }, [placeReplayHead, prefetchReplaySubs, publishReplay]);

  const loadReplayFuture = useCallback(async () => {
    const state = replayRef.current;
    if (state.phase !== 'active' || !state.bars.length) return state;
    const last = state.bars[state.bars.length - 1];
    const token = loadGenRef.current.current();
    const more = await loadMoreReplayFutureBars({
      symbolId: live.current.symbolId,
      tfId: live.current.tfId,
      afterTs: last.timestamp,
    });
    if (!loadGenRef.current.isCurrent(token)) return null;
    if (!more.bars.length) return replayRef.current;
    const bars = mergeReplayBars(replayRef.current.bars, more.bars);
    const next = { ...replayRef.current, bars };
    publishReplay(next);
    return next;
  }, [publishReplay]);

  const stepChartReplay = useCallback(async (steps = 1) => {
    const chart = chartRef.current;
    let state = replayRef.current;
    if (!chart || state.phase !== 'active') return false;
    if (state.cursor >= state.bars.length - 1) {
      state = await loadReplayFuture();
      if (!state) return false;
    }
    const cursor = nextReplayCursor(state.bars, state.cursor, steps);
    if (cursor === state.cursor) {
      publishReplay({ ...state, cursor });
      return false;
    }
    const sink = liveBarSinkRef.current;
    if (sink?.callback) {
      // Append in place so a panned view stays where the user left it.
      for (let i = state.cursor + 1; i <= cursor; i += 1) sink.callback(state.bars[i]);
      lastBarRef.current = state.bars[cursor];
      publishReplay({ ...state, cursor, forming: null });
      placeReplayHead(chart);
      return true;
    }
    publishReplay({ ...state, cursor, forming: null });
    lastBarRef.current = state.bars[cursor];
    chart.resetData();
    placeReplayHead(chart);
    return true;
  }, [loadReplayFuture, placeReplayHead, publishReplay]);

  /** Advance playback by one price tick, building the next candle from open to close. */
  const tickChartReplay = useCallback((speedId) => {
    const chart = chartRef.current;
    const state = replayRef.current;
    if (!chart || state.phase !== 'active') return;
    const sink = liveBarSinkRef.current;
    const full = state.bars[state.cursor + 1];
    if (!full) return;
    if (!sink?.callback) {
      void stepChartReplay(1);
      return;
    }
    let forming = state.forming;
    if (!forming) {
      prefetchReplaySubs();
      const { symbolId, tfId } = live.current;
      const subs = replaySubsRef.current;
      forming = {
        index: 0,
        frames: buildReplayFrames(full, {
          speedId,
          digits: chartSymbol(symbolId).decimals,
          subBars: subs.key === `${symbolId}:${tfId}` ? subs.bars : [],
          tfMs: timeframe(tfId).ms,
        }),
      };
    }
    const frame = forming.frames[forming.index];
    forming.index += 1;
    lastBarRef.current = frame;
    sink.callback(frame);
    if (forming.index === 1) placeReplayHead(chart);
    if (forming.index >= forming.frames.length) {
      publishReplay({ ...state, cursor: state.cursor + 1, forming: null });
    } else {
      replayRef.current = { ...state, forming };
    }
  }, [placeReplayHead, prefetchReplaySubs, publishReplay, stepChartReplay]);

  const exitChartReplay = useCallback(() => {
    const chart = chartRef.current;
    publishReplay({ phase: 'live', bars: [], cursor: 0, cut: false });
    lastBarRef.current = null;
    replayFollowRef.current = true;
    chart?.setOffsetRightDistance?.(LIVE_OFFSET_RIGHT_PX);
    chart?.resetData();
  }, [publishReplay]);

  const pixelToReplayBar = useCallback((clientX, clientY) => {
    const el = containerRef.current;
    const chart = chartRef.current;
    if (!el || !chart) return null;
    const rect = el.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const pt = chart.convertFromPixel?.({ x: localX, y: localY }, { paneId: 'candle_pane', absolute: true });
    const dataIndex = Number.isFinite(Number(pt?.dataIndex)) ? Math.round(Number(pt.dataIndex)) : null;
    const list = chart.getDataList?.() || [];
    if (dataIndex == null || !list.length) return null;
    const clamped = Math.max(0, Math.min(dataIndex, list.length - 1));
    return { x: localX, dataIndex: clamped, bar: list[clamped] };
  }, [containerRef]);

  const setChartAppearance = useCallback((patch) => {
    setAppearanceState((cur) => {
      const next = normalizeAppearance({ ...cur, ...patch });
      writeChartAppearance(storage(), live.current.userId, next);
      return next;
    });
  }, []);

  const setChartType = useCallback((type) => {
    setChartTypeState(type);
    const footprint = type === 'footprint';
    const area = type === 'line' || type === 'area';
    chartRef.current?.setStyles({
      candle: {
        type: area ? 'area' : footprint ? 'candle_solid' : type,
        area: { backgroundColor: type === 'line' ? [{ offset: 0, color: 'transparent' }, { offset: 1, color: 'transparent' }] : undefined },
      },
    });
  }, []);

  const toggleIndicator = useCallback(
    (name) => {
      const chart = chartRef.current;
      if (!chart) return;
      if (chart.getIndicators({ name }).length) {
        chart.removeIndicator({ name });
        setIndicators((l) => l.filter((n) => n !== name));
      } else {
        const indicatorLimit = live.current.planLimits?.indicators ?? null;
        if (indicatorLimit !== null && chart.getIndicators().filter((i) => live.current.indicators.includes(i.name)).length >= indicatorLimit) {
          setPlanNotice(`Your plan allows ${indicatorLimit} indicator${indicatorLimit === 1 ? '' : 's'} per chart. Upgrade to add more.`);
          return;
        }
        setPlanNotice('');
        const onMain = INDICATOR_PANES[name];
        chart.createIndicator({ name, ...(onMain ? { paneId: onMain } : {}) }, !!onMain);
        setIndicators((l) => [...l, name]);
      }
      live.current.indicators = chart.getIndicators().map((i) => i.name);
      scheduleSave();
    },
    [scheduleSave],
  );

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

  return {
    ready, loadError, status, feedStatus, relayQuote, limitHit, planNotice, maxDrawings: MAX_DRAWINGS_PER_USER, indicators, showVolume, chartType, activeTool, selected, magnet, locked, hidden, appearance, replay,
    startDrawing, cancelDrawing, removeAll, removeSelected, setMagnet, setLocked, setHidden,
    styleSelected, setSelectedNote, setChartType, setChartAppearance, toggleIndicator, toggleVolume, flush, syncPositionLines, syncMarketBidAsk, resetTerminalLinePrice, localToCandlePrice, pixelToCandlePrice, getVisiblePriceRange, pushLiveTick,
    startReplaySelect, cancelReplaySelect, startReplayAtIndex, startReplayAtTime, stepChartReplay, tickChartReplay, exitChartReplay, pixelToReplayBar, armReplayFollow, getReplayPhase,
    getChart: () => chartRef.current,
  };
}
