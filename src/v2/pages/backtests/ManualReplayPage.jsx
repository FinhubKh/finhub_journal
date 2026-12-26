import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  LuArrowLeft,
  LuArrowUpRight,
  LuCalendar,
  LuCheck,
  LuChevronDown,
  LuClock,
  LuCrosshair,
  LuEye,
  LuEyeOff,
  LuFastForward,
  LuLock,
  LuLockOpen,
  LuMagnet,
  LuMaximize2,
  LuMinimize2,
  LuMinus,
  LuMousePointer2,
  LuPanelRightClose,
  LuPanelRightOpen,
  LuPause,
  LuPencil,
  LuPlay,
  LuRotateCcw,
  LuRuler,
  LuSave,
  LuScissors,
  LuSkipForward,
  LuSquare,
  LuStickyNote,
  LuTrash2,
  LuType,
  LuX,
} from 'react-icons/lu';
import { getUserId } from '../../../api/auth';
import { createBacktest } from '../../../api/backtests';
import { useTheme } from '../../../context/ThemeContext';
import {
  fromDateTimeLocalValue,
  loadMoreReplayFutureBars,
  loadReplayWindow,
  loadSubCandlesWindow,
  toDateTimeLocalValue,
} from '../../../lib/backtestReplay/replayCandles';
import {
  appendFutureBars,
  applyReplayTick,
  buildReplayBacktestPayload,
  cancelAllReplayOrders,
  cancelReplayOrder,
  closeAllReplayPositions,
  closeReplayPosition,
  combineLiveStats,
  computeClosedStats,
  createReplayState,
  cutReplayAtIndex,
  DEFAULT_REPLAY_BALANCE,
  deserializeReplaySession,
  findNextSessionIndex,
  getCurrentBar,
  getReplayQuote,
  modifyReplayPosition,
  moveReplayToBreakeven,
  placeReplayOrder,
  rehydrateReplayState,
  REPLAY_SPEEDS,
  REPLAY_STORAGE_KEY,
  replaySymbolSpec,
  replayValuePerUnit,
  serializeReplaySession,
  SESSION_JUMPS,
  stepReplayBar,
  switchReplayTimeframe,
} from '../../../lib/backtestReplay/replayEngine';
import {
  generateCandleTicks,
  liveTickTimingForSpeed,
} from '../../../lib/backtestReplay/replayTicks';
import {
  CHART_SYMBOLS,
  DEFAULT_CHART_SYMBOL,
  DEFAULT_TIMEFRAME,
  TIMEFRAMES,
  chartSymbol,
  timeframe,
} from '../../../lib/chart/markets';
import {
  calcRiskPosition,
  defaultBracketPrices,
  estimateLevelPnl,
  snapPriceToSpec,
} from '../../../lib/terminalRisk';
import useChartTokens from '../../lib/useChartTokens';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import { IconButton } from '../../ui/IconButton';
import Input from '../../ui/Input';
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from '../../ui/Menu';
import Modal from '../../ui/Modal';
import Seg from '../../ui/Seg';
import ReplayDock from './ReplayDock';
import ReplayOrderPanel from './ReplayOrderPanel';
import useReplayChart from './useReplayChart';
import './manualReplay.css';

const TOOL_GROUPS = [
  { id: 'lines', label: 'Lines', icon: <LuMinus />, tools: [
    ['segment', 'Trend line'], ['rayLine', 'Ray'], ['straightLine', 'Extended line'], ['horizontalStraightLine', 'Horizontal line'],
    ['verticalStraightLine', 'Vertical line'], ['horizontalRayLine', 'Horizontal ray'], ['priceLine', 'Price line'],
    ['parallelStraightLine', 'Parallel channel'], ['arrow', 'Arrow'],
  ] },
  { id: 'fib', label: 'Fibonacci', icon: <LuRuler />, tools: [['fibonacciLine', 'Fib retracement'], ['fibExtension', 'Fib extension']] },
  { id: 'shapes', label: 'Shapes', icon: <LuSquare />, tools: [
    ['rect', 'Rectangle'], ['circle', 'Circle'], ['ellipse', 'Ellipse'], ['triangle', 'Triangle'],
  ] },
  { id: 'brush', label: 'Brush', icon: <LuPencil />, tools: [['brush', 'Brush']] },
  { id: 'text', label: 'Annotation', icon: <LuType />, tools: [['text', 'Text'], ['simpleAnnotation', 'Annotation'], ['simpleTag', 'Tag']] },
  { id: 'measure', label: 'Position & measure', icon: <LuArrowUpRight />, tools: [
    ['longPosition', 'Long position'], ['shortPosition', 'Short position'], ['priceRange', 'Price range'], ['dateRange', 'Date range'], ['measure', 'Measure'],
  ] },
];

const CHART_TYPES = [
  { id: 'candle_solid', label: 'Candles' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
];

const INDICATORS = ['MA', 'EMA', 'BOLL', 'RSI', 'MACD'];
const COLORS = ['#0f9f6e', '#2563eb', '#0d9488', '#22a06b', '#f59e0b', '#e5484d', '#ec4899', '#9ca3af'];
const NOTE_PRESETS = ['POI', 'OB', 'FVG', 'BSL', 'SSL', 'BOS', 'CHoCH', 'EQH', 'EQL'];

const JUMP_PRESETS = [
  { id: '3d', label: '3D ago', days: 3 },
  { id: '7d', label: '1W ago', days: 7 },
  { id: '30d', label: '1M ago', days: 30 },
  { id: '90d', label: '3M ago', days: 90 },
  { id: '180d', label: '6M ago', days: 180 },
  { id: '365d', label: '1Y ago', days: 365 },
];

const REPLAY_MODES = [
  { id: 'live', label: 'Live' },
  { id: 'bar', label: 'Bar' },
];

const SAVE_FORM_ID = 'rp-save-form';

function defaultStartTs() {
  // Default 14 days back so users immediately have plenty of real intraday history ahead to replay
  return Date.now() - 14 * 86_400_000;
}

function fmtReplayClock(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function replayStorageKey() {
  const uid = getUserId?.();
  return uid ? `${REPLAY_STORAGE_KEY}:${uid}` : REPLAY_STORAGE_KEY;
}

function readSavedReplaySession() {
  try {
    return deserializeReplaySession(window.localStorage.getItem(replayStorageKey()));
  } catch {
    return null;
  }
}

function writeSavedReplaySession(state) {
  try {
    const key = replayStorageKey();
    const payload = serializeReplaySession(state);
    if (!payload) return;
    const hasActivity = payload.positions.length > 0
      || payload.pendingOrders.length > 0
      || payload.closedTrades.length > 0;
    if (!hasActivity) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    /* ignore storage quota / private mode */
  }
}

function clearSavedReplaySession() {
  try {
    window.localStorage.removeItem(replayStorageKey());
  } catch {
    /* ignore */
  }
}

export default function ManualReplayPage() {
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const tokens = useChartTokens();

  const [symbolId, setSymbolId] = useState(DEFAULT_CHART_SYMBOL);
  const [tfId, setTfId] = useState(DEFAULT_TIMEFRAME);
  const [startInput, setStartInput] = useState(() => toDateTimeLocalValue(defaultStartTs()));
  const [initialBalance, setInitialBalance] = useState(DEFAULT_REPLAY_BALANCE);
  const [spreadEnabled, setSpreadEnabled] = useState(false);

  const [replay, setReplay] = useState(() => createReplayState({
    symbolId: DEFAULT_CHART_SYMBOL,
    tfId: DEFAULT_TIMEFRAME,
    initialBalance: DEFAULT_REPLAY_BALANCE,
  }));
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreFuture, setHasMoreFuture] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadNotice, setLoadNotice] = useState('');

  const [playing, setPlaying] = useState(false);
  const [replayMode, setReplayMode] = useState('live'); // 'live' (tick-by-tick market motion) | 'bar' (whole candle)
  const [subFeedTf, setSubFeedTf] = useState(null);
  const [speedId, setSpeedId] = useState('1');
  const [autoFollow, setAutoFollow] = useState(true);
  const [resumedBanner, setResumedBanner] = useState('');
  const [cutMode, setCutMode] = useState(false);
  const [cutHover, setCutHover] = useState(null); // { x, bar, dataIndex, paneWidth }
  const [showTradeMarkers, setShowTradeMarkers] = useState(true);
  const [ticketOpen, setTicketOpen] = useState(true);
  const [full, setFull] = useState(false);
  const [openGroup, setOpenGroup] = useState(null);
  const [noteOpen, setNoteOpen] = useState(false);

  const [draft, setDraft] = useState({
    side: 'buy',
    orderType: 'market',
    riskMode: 'lots',
    riskValue: '1',
    fixedLots: '0.10',
    entryInput: '',
    slInput: '',
    tpInput: '',
  });
  const [pickTarget, setPickTarget] = useState(null);
  const [pickHover, setPickHover] = useState(null);

  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const containerRef = useRef(null);
  const noteInputRef = useRef(null);
  const loadEpochRef = useRef(0);
  const replayRef = useRef(replay);
  replayRef.current = replay;
  const autoFollowRef = useRef(autoFollow);
  autoFollowRef.current = autoFollow;
  const speedIdRef = useRef(speedId);
  speedIdRef.current = speedId;
  const loadingMoreRef = useRef(false);
  const subLoadingRef = useRef(false);
  const persistTimerRef = useRef(null);
  const subBarsRef = useRef([]);
  const tickQueueRef = useRef({ targetIndex: -1, frames: [], index: 0 });

  const resetTickQueue = useCallback(() => {
    tickQueueRef.current = { targetIndex: -1, frames: [], index: 0 };
  }, []);

  /** Synchronously update replayRef AND React state so rapid rAF ticks can never overwrite user orders/edits. */
  const commitReplay = useCallback((nextState) => {
    replayRef.current = nextState;
    setReplay(nextState);
  }, []);

  const updateReplay = useCallback((updater) => {
    const next = updater(replayRef.current);
    if (next === replayRef.current) return next;
    replayRef.current = next;
    setReplay(next);
    return next;
  }, []);

  const chart = useReplayChart({ containerRef, symbolId, tfId, tokens, isDark });
  const sym = chartSymbol(symbolId);
  const currentBar = getCurrentBar(replay);
  const quote = useMemo(() => getReplayQuote(replay), [replay]);
  const spec = useMemo(() => replaySymbolSpec(symbolId, quote?.mid), [symbolId, quote?.mid]);
  // Split closed-trade stats (recomputed only on trade close) from O(openPositions) live equity.
  const closedStats = useMemo(() => computeClosedStats(replay.closedTrades), [replay.closedTrades]);
  const stats = useMemo(() => combineLiveStats(closedStats, replay), [closedStats, replay]);

  const patchDraft = useCallback((patch) => {
    setDraft((cur) => ({ ...cur, ...patch }));
  }, []);

  const notifyStepEvents = useCallback((events, digits) => {
    if (!events || !events.length) return;
    if (events.length <= 2) {
      for (const ev of events) {
        if (ev.type === 'tp_hit') toast.success(`TP hit · +$${Math.abs(ev.pnlUsd).toFixed(2)}`);
        else if (ev.type === 'sl_hit') toast.error(`SL hit · -$${Math.abs(ev.pnlUsd).toFixed(2)}`);
        else if (ev.type === 'order_filled') toast.info(`${ev.side.toUpperCase()} filled @ ${ev.price.toFixed(digits)}`);
      }
      return;
    }
    const fills = events.filter((e) => e.type === 'order_filled').length;
    const tps = events.filter((e) => e.type === 'tp_hit');
    const sls = events.filter((e) => e.type === 'sl_hit');
    const net = [...tps, ...sls].reduce((sum, e) => sum + (Number(e.pnlUsd) || 0), 0);
    const parts = [];
    if (fills) parts.push(`${fills} filled`);
    if (tps.length) parts.push(`${tps.length} TP`);
    if (sls.length) parts.push(`${sls.length} SL`);
    const pnlPart = (tps.length || sls.length) ? ` · ${net >= 0 ? '+' : '-'}$${Math.abs(net).toFixed(2)}` : '';
    toast[net >= 0 ? 'success' : 'info'](`${parts.join(', ')}${pnlPart}`);
  }, []);

  // Load historical candle window centered at `targetStartTs` (supports fresh load, MTF preserve, or saved-session resume)
  const loadWindow = useCallback(async (
    nextSymbol,
    nextTf,
    targetStartTs,
    { clearDrawings = false, preserveSession = false, savedSession = null } = {},
  ) => {
    const epoch = loadEpochRef.current + 1;
    loadEpochRef.current = epoch;
    resetTickQueue();
    subBarsRef.current = [];
    setSubFeedTf(null);
    setPlaying(false);
    setCutMode(false);
    setCutHover(null);
    setPickTarget(null);
    setPickHover(null);
    setLoading(true);
    setLoadError('');
    setLoadNotice('');

    try {
      const res = await loadReplayWindow({
        symbolId: nextSymbol,
        tfId: nextTf,
        startTs: targetStartTs,
        warmupCount: 200,
        futureCount: 700,
      });
      if (loadEpochRef.current !== epoch) return;

      if (!res.ok || !res.bars.length) {
        setLoadError(res.message || 'Could not load historical candles for that date.');
        setHasMoreFuture(false);
        setLoading(false);
        return;
      }

      let nextState;
      if (savedSession) {
        let startIdx = res.startIndex;
        if (Number.isFinite(Number(savedSession.startTs))) {
          for (let i = 0; i < res.bars.length; i += 1) {
            if (res.bars[i].timestamp <= savedSession.startTs) startIdx = i;
            else break;
          }
          startIdx = Math.min(startIdx, res.startIndex);
        }
        nextState = rehydrateReplayState(savedSession, {
          bars: res.bars,
          cursorIndex: res.startIndex,
          startIndex: startIdx,
        });
      } else if (preserveSession && replayRef.current.symbolId === nextSymbol) {
        const prev = replayRef.current;
        const revealedPrev = prev.bars.slice(0, prev.cursorIndex + 1);
        if (prev.formingBar) revealedPrev.push(prev.formingBar);
        nextState = switchReplayTimeframe(prev, {
          nextTfId: nextTf,
          nextBars: res.bars,
          anchorTs: targetStartTs,
          revealedPrevBars: revealedPrev,
        });
      } else {
        nextState = createReplayState({
          symbolId: nextSymbol,
          tfId: nextTf,
          initialBalance,
          spreadEnabled,
          bars: res.bars,
          cursorIndex: res.startIndex,
        });
      }

      commitReplay(nextState);
      setHasMoreFuture(Boolean(res.hasMoreFuture));
      setLoadNotice(res.notice || '');
      if (res.actualStartTs && !preserveSession) {
        setStartInput(toDateTimeLocalValue(res.actualStartTs));
      }
      if (!preserveSession && !savedSession) {
        setDraft((cur) => ({ ...cur, entryInput: '', slInput: '', tpInput: '' }));
      }
      chart.setVisibleBars(nextState.bars.slice(0, nextState.cursorIndex + 1), nextSymbol, nextTf, { clearDrawings });

      // Non-blocking background preloader for real lower-timeframe sub-candles (for authentic Live Tick motion)
      const curBarNow = nextState.bars[nextState.cursorIndex];
      const lastBarNow = nextState.bars[nextState.bars.length - 1];
      if (curBarNow && lastBarNow && lastBarNow.timestamp > curBarNow.timestamp) {
        const tfMs = timeframe(nextTf).ms;
        const subToTs = Math.min(lastBarNow.timestamp + tfMs, curBarNow.timestamp + tfMs * 60);
        void loadSubCandlesWindow({
          symbolId: nextSymbol,
          parentTfId: nextTf,
          fromTs: curBarNow.timestamp,
          toTs: subToTs,
        }).then((subRes) => {
          if (loadEpochRef.current !== epoch) return;
          subBarsRef.current = subRes.bars || [];
          setSubFeedTf(subRes.subTfId || null);
        });
      }
    } catch (err) {
      if (loadEpochRef.current !== epoch) return;
      setLoadError(err?.message || 'Failed to fetch historical market candles.');
    } finally {
      if (loadEpochRef.current === epoch) setLoading(false);
    }
  }, [chart, initialBalance, spreadEnabled, resetTickQueue]);

  // Initial load once KLineChart is mounted — auto-resumes any in-progress localStorage session
  useEffect(() => {
    if (!chart.ready) return;
    const saved = readSavedReplaySession();
    if (saved) {
      setSymbolId(saved.symbolId);
      setTfId(saved.tfId);
      setInitialBalance(saved.initialBalance);
      setSpreadEnabled(Boolean(saved.spreadEnabled));
      setStartInput(toDateTimeLocalValue(saved.cursorTs));
      const pnl = Number(saved.balance) - Number(saved.initialBalance);
      const count = Array.isArray(saved.closedTrades) ? saved.closedTrades.length : 0;
      const openCount = Array.isArray(saved.positions) ? saved.positions.length : 0;
      setResumedBanner(
        `Resumed ${saved.symbolId} ${saved.tfId} session · ${count} closed, ${openCount} open · ${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)}`,
      );
      void loadWindow(saved.symbolId, saved.tfId, saved.cursorTs, { savedSession: saved });
      return;
    }
    const ts = fromDateTimeLocalValue(startInput);
    void loadWindow(symbolId, tfId, Number.isFinite(ts) ? ts : defaultStartTs(), { clearDrawings: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart.ready]);

  // Debounced auto-save to localStorage + immediate flush on tab hide / unload
  useEffect(() => {
    if (!replay.bars.length) return undefined;
    window.clearTimeout(persistTimerRef.current);
    persistTimerRef.current = window.setTimeout(() => {
      writeSavedReplaySession(replay);
    }, 450);
    return () => window.clearTimeout(persistTimerRef.current);
  }, [replay.cursorIndex, replay.positions, replay.pendingOrders, replay.closedTrades, replay.balance, replay.tfId, replay.symbolId, replay.bars.length]);

  useEffect(() => {
    const flush = () => writeSavedReplaySession(replayRef.current);
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        setPlaying(false);
        flush();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  // Background prefetch earlier (< 200 bars ahead) fetching 800 bars so 10x/20x never stalls
  const maybePrefetchFuture = useCallback(async (curState) => {
    if (!hasMoreFuture || loadingMoreRef.current || !curState.bars.length) return;
    const remaining = curState.bars.length - 1 - curState.cursorIndex;
    if (remaining > 200) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    const epoch = loadEpochRef.current;
    try {
      const lastTs = curState.bars[curState.bars.length - 1].timestamp;
      const more = await loadMoreReplayFutureBars({
        symbolId: curState.symbolId,
        tfId: curState.tfId,
        afterTs: lastTs,
        count: 800,
      });
      if (loadEpochRef.current !== epoch) return;
      if (more.bars.length) {
        updateReplay((prev) => appendFutureBars(prev, more.bars));
      }
      setHasMoreFuture(Boolean(more.hasMoreFuture));
    } catch {
      /* keep current buffer silently */
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMoreFuture]);

  // Opportunistically roll real LTF sub-candles forward as the replay advances
  const maybePrefetchSubCandles = useCallback((curState) => {
    if (subLoadingRef.current || !curState.bars.length) return;
    const curBarNow = curState.bars[curState.cursorIndex];
    const lastBarNow = curState.bars[curState.bars.length - 1];
    if (!curBarNow || !lastBarNow) return;
    const tfMs = timeframe(curState.tfId).ms;
    const subs = subBarsRef.current;
    const lastSubTs = subs.length ? subs[subs.length - 1].timestamp : 0;
    if (lastSubTs >= curBarNow.timestamp + tfMs * 10 || lastSubTs >= lastBarNow.timestamp) return;

    subLoadingRef.current = true;
    const epoch = loadEpochRef.current;
    const fromTs = curBarNow.timestamp;
    const toTs = Math.min(lastBarNow.timestamp + tfMs, fromTs + tfMs * 60);
    void loadSubCandlesWindow({
      symbolId: curState.symbolId,
      parentTfId: curState.tfId,
      fromTs,
      toTs,
    }).then((subRes) => {
      if (loadEpochRef.current !== epoch) return;
      if (subRes.bars?.length) {
        subBarsRef.current = subRes.bars;
        setSubFeedTf(subRes.subTfId || null);
      }
    }).finally(() => {
      subLoadingRef.current = false;
    });
  }, []);

  // Flush any half-formed live candle cleanly to its close (evaluating all remaining ticks in order)
  const flushFormingCandle = useCallback((stateIn) => {
    const q = tickQueueRef.current;
    if (!stateIn.formingBar || q.targetIndex < 0 || q.index >= q.frames.length) {
      resetTickQueue();
      return { state: stateIn, events: [], flushed: false };
    }
    let cur = stateIn;
    const allEvents = [];
    let lastBar = stateIn.formingBar;
    for (let i = q.index; i < q.frames.length; i += 1) {
      const f = q.frames[i];
      const r = applyReplayTick(cur, {
        targetIndex: q.targetIndex,
        bar: f.bar,
        tickPrice: f.tickPrice,
        prevPrice: f.prevPrice,
        progress: f.progress,
        isFinalTick: f.isFinalTick,
      });
      cur = r.state;
      lastBar = f.bar;
      if (r.events.length) allEvents.push(...r.events);
    }
    resetTickQueue();
    if (lastBar) chart.appendBar(lastBar, { follow: autoFollowRef.current });
    return { state: cur, events: allEvents, flushed: true };
  }, [chart, resetTickQueue]);

  // Advance 1 live micro-tick so the current candle breathes, wicks, and fills orders like a real market
  const handleLiveTick = useCallback(() => {
    const cur = replayRef.current;
    if (!cur.bars.length) {
      setPlaying(false);
      return;
    }
    let q = tickQueueRef.current;
    if (q.targetIndex < 0 || q.index >= q.frames.length) {
      const timing = liveTickTimingForSpeed(speedIdRef.current);
      const tfMs = timeframe(cur.tfId).ms;

      // If active bar was clamped after an upward MTF switch, finish ticking that candle before opening the next one.
      if (cur.pendingFullActiveBar) {
        const full = cur.pendingFullActiveBar;
        const clamped = cur.bars[cur.cursorIndex];
        const syntheticRemaining = {
          timestamp: full.timestamp,
          open: clamped ? clamped.close : full.open,
          high: Math.max(full.high, clamped ? clamped.high : full.high),
          low: Math.min(full.low, clamped ? clamped.low : full.low),
          close: full.close,
          volume: full.volume,
        };
        const rawFrames = generateCandleTicks(syntheticRemaining, {
          ticksPerBar: Math.max(2, Math.round(timing.ticksPerBar / 2)),
          digits: spec.digits,
          subBars: subBarsRef.current,
          tfMs,
        });
        const frames = rawFrames.map((f) => ({
          ...f,
          bar: {
            timestamp: full.timestamp,
            open: full.open,
            high: Math.max(clamped ? clamped.high : full.open, f.bar.high),
            low: Math.min(clamped ? clamped.low : full.open, f.bar.low),
            close: f.bar.close,
            volume: Math.max(clamped ? clamped.volume : 0, f.bar.volume),
          },
        }));
        q = { targetIndex: cur.cursorIndex, frames, index: 0, completingClamped: full };
        tickQueueRef.current = q;
      } else {
        const nextIdx = cur.cursorIndex + 1;
        if (nextIdx >= cur.bars.length) {
          setPlaying(false);
          return;
        }
        const frames = generateCandleTicks(cur.bars[nextIdx], {
          ticksPerBar: timing.ticksPerBar,
          digits: spec.digits,
          subBars: subBarsRef.current,
          tfMs,
        });
        q = { targetIndex: nextIdx, frames, index: 0, completingClamped: null };
        tickQueueRef.current = q;
      }
    }

    const frame = q.frames[q.index];
    q.index += 1;

    const result = applyReplayTick(cur, {
      targetIndex: q.targetIndex,
      bar: frame.bar,
      tickPrice: frame.tickPrice,
      prevPrice: frame.prevPrice,
      progress: frame.progress,
      isFinalTick: frame.isFinalTick,
    });

    let nextState = result.state;
    if (frame.isFinalTick && q.completingClamped) {
      const nextBars = nextState.bars.slice();
      nextBars[q.targetIndex] = q.completingClamped;
      nextState = { ...nextState, bars: nextBars, pendingFullActiveBar: null };
    }

    chart.appendBar(frame.bar, { follow: autoFollowRef.current });
    commitReplay(nextState);
    notifyStepEvents(result.events, spec.digits);

    if (frame.isFinalTick) {
      resetTickQueue();
      if (result.reachedEnd) {
        setPlaying(false);
      } else {
        void maybePrefetchFuture(nextState);
        maybePrefetchSubCandles(nextState);
      }
    }
  }, [chart, commitReplay, maybePrefetchFuture, maybePrefetchSubCandles, notifyStepEvents, resetTickQueue, spec.digits]);

  // Advance `steps` full bars (cleanly completing any mid-candle forming bar first)
  const handleStep = useCallback((steps = 1) => {
    let cur = replayRef.current;
    if (!cur.bars.length) {
      setPlaying(false);
      return;
    }
    const allEvents = [];
    let remainSteps = Math.max(1, Math.floor(steps));

    if (cur.formingBar) {
      const flushed = flushFormingCandle(cur);
      cur = flushed.state;
      allEvents.push(...flushed.events);
      if (flushed.flushed) remainSteps -= 1;
    }

    let reachedEnd = cur.cursorIndex >= cur.bars.length - 1 && !cur.pendingFullActiveBar;
    if (remainSteps > 0 && !reachedEnd) {
      const prevIdx = cur.cursorIndex;
      const hadPendingClamped = Boolean(cur.pendingFullActiveBar);
      const result = stepReplayBar(cur, remainSteps);
      if (result.advanced > 0) {
        const fromIdx = hadPendingClamped ? prevIdx : prevIdx + 1;
        const added = result.state.bars.slice(fromIdx, result.state.cursorIndex + 1);
        chart.appendBars(added, { follow: autoFollowRef.current });
        cur = result.state;
        allEvents.push(...result.events);
        reachedEnd = result.reachedEnd;
      }
    }

    commitReplay(cur);
    notifyStepEvents(allEvents, spec.digits);

    if (reachedEnd) {
      setPlaying(false);
    } else {
      void maybePrefetchFuture(cur);
    }
  }, [chart, commitReplay, flushFormingCandle, maybePrefetchFuture, notifyStepEvents, spec.digits]);

  // Jump straight to next London / New York / Asian Open / Next UTC Day while simulating every bar along the way
  const handleJumpToSession = useCallback(async (sessionTarget) => {
    setPlaying(false);
    let cur = replayRef.current;
    if (!cur.bars.length) return;
    const allEvents = [];

    if (cur.formingBar) {
      const flushed = flushFormingCandle(cur);
      cur = flushed.state;
      allEvents.push(...flushed.events);
    }

    let targetIdx = findNextSessionIndex(cur.bars, cur.cursorIndex, sessionTarget);

    if (targetIdx === -1 && hasMoreFuture) {
      setLoadingMore(true);
      try {
        const lastTs = cur.bars[cur.bars.length - 1].timestamp;
        const more = await loadMoreReplayFutureBars({
          symbolId: cur.symbolId,
          tfId: cur.tfId,
          afterTs: lastTs,
          count: 800,
        });
        if (more.bars.length) {
          cur = appendFutureBars(cur, more.bars);
          setReplay(cur);
          setHasMoreFuture(Boolean(more.hasMoreFuture));
          targetIdx = findNextSessionIndex(cur.bars, cur.cursorIndex, sessionTarget);
        }
      } finally {
        setLoadingMore(false);
      }
    }

    if (targetIdx === -1) {
      if (allEvents.length) {
        replayRef.current = cur;
        setReplay(cur);
        notifyStepEvents(allEvents, spec.digits);
      }
      toast.info('No further matching session in loaded history');
      return;
    }

    const steps = targetIdx - cur.cursorIndex;
    const prevIdx = cur.cursorIndex;
    const result = stepReplayBar(cur, steps);
    if (result.advanced <= 0) return;

    const added = result.state.bars.slice(prevIdx + 1, result.state.cursorIndex + 1);
    chart.appendBars(added, { follow: true });
    replayRef.current = result.state;
    setReplay(result.state);
    notifyStepEvents([...allEvents, ...result.events], spec.digits);
    const meta = SESSION_JUMPS.find((j) => j.id === sessionTarget);
    toast.info(`Jumped +${result.advanced} bars → ${meta?.label || sessionTarget}`);
    void maybePrefetchFuture(result.state);
  }, [chart, flushFormingCandle, hasMoreFuture, maybePrefetchFuture, notifyStepEvents, spec.digits]);

  // Smooth requestAnimationFrame playback loop (supports Live Tick formation AND Bar-by-bar mode)
  useEffect(() => {
    if (!playing) return undefined;
    const useLive = replayMode === 'live';
    const intervalMs = useLive
      ? liveTickTimingForSpeed(speedId).tickMs
      : (REPLAY_SPEEDS.find((s) => s.id === speedId) || REPLAY_SPEEDS[1]).ms;

    let rafId = 0;
    let lastTs = performance.now();
    let acc = 0;

    const tick = (now) => {
      const dt = Math.min(250, Math.max(0, now - lastTs));
      lastTs = now;
      acc += dt;
      const due = Math.floor(acc / intervalMs);
      if (due > 0) {
        acc -= due * intervalMs;
        if (useLive) {
          const runs = Math.min(due, 3);
          for (let r = 0; r < runs; r += 1) handleLiveTick();
        } else {
          handleStep(Math.min(due, 4));
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, replayMode, speedId, handleLiveTick, handleStep]);

  function handleReplayModeChange(nextMode) {
    if (nextMode === replayMode) return;
    if (nextMode === 'bar' && replayRef.current.formingBar) {
      const flushed = flushFormingCandle(replayRef.current);
      replayRef.current = flushed.state;
      setReplay(flushed.state);
      notifyStepEvents(flushed.events, spec.digits);
    }
    setReplayMode(nextMode);
  }

  // Sync symbol (starts fresh session) / timeframe (NON-DESTRUCTIVE MTF switch!)
  function handleSymbolChange(nextSym) {
    if (nextSym === symbolId) return;
    setResumedBanner('');
    clearSavedReplaySession();
    setSymbolId(nextSym);
    const ts = fromDateTimeLocalValue(startInput);
    void loadWindow(nextSym, tfId, Number.isFinite(ts) ? ts : defaultStartTs(), { clearDrawings: true });
  }

  function handleTimeframeChange(nextTf) {
    if (nextTf === tfId) return;
    setTfId(nextTf);
    const cur = replayRef.current;
    const anchorTs = cur.exactAnchorTs || currentBar?.timestamp || fromDateTimeLocalValue(startInput) || defaultStartTs();
    void loadWindow(symbolId, nextTf, anchorTs, { clearDrawings: false, preserveSession: true });
  }

  function handleJumpToInput(e) {
    e?.preventDefault();
    const ts = fromDateTimeLocalValue(startInput);
    if (!Number.isFinite(ts)) {
      toast.error('Pick a valid start date and time.');
      return;
    }
    setResumedBanner('');
    clearSavedReplaySession();
    void loadWindow(symbolId, tfId, ts, { clearDrawings: false });
  }

  function handleQuickPreset(daysAgo) {
    const ts = Date.now() - daysAgo * 86_400_000;
    setStartInput(toDateTimeLocalValue(ts));
    setResumedBanner('');
    clearSavedReplaySession();
    void loadWindow(symbolId, tfId, ts, { clearDrawings: false });
  }

  function handleResetSession() {
    resetTickQueue();
    setPlaying(false);
    setResumedBanner('');
    clearSavedReplaySession();
    const next = createReplayState({
      symbolId: replay.symbolId,
      tfId: replay.tfId,
      initialBalance,
      spreadEnabled,
      bars: replay.bars,
      cursorIndex: replay.startIndex,
    });
    commitReplay(next);
    chart.setVisibleBars(next.bars.slice(0, next.cursorIndex + 1), next.symbolId, next.tfId);
    toast.info('Replay reset to start point');
  }

  const handleInitialBalanceChange = useCallback((val) => {
    const raw = Number(val);
    const safe = Number.isFinite(raw) ? Math.min(10_000_000, Math.max(100, raw)) : DEFAULT_REPLAY_BALANCE;
    setInitialBalance(safe);
    updateReplay((cur) => {
      if (cur.positions.length || cur.pendingOrders.length || cur.closedTrades.length) return cur;
      return createReplayState({
        symbolId: cur.symbolId,
        tfId: cur.tfId,
        initialBalance: safe,
        spreadEnabled: cur.spreadEnabled,
        bars: cur.bars,
        cursorIndex: cur.cursorIndex,
      });
    });
  }, [updateReplay]);

  const handleSpreadToggle = useCallback((on) => {
    setSpreadEnabled(on);
    updateReplay((cur) => ({ ...cur, spreadEnabled: Boolean(on) }));
  }, [updateReplay]);

  const handleCloseOrderPanel = useCallback(() => setTicketOpen(false), []);

  // Sizing calculation for Order Ticket & Chart Lines
  const liveEntry = draft.side === 'buy' ? (quote?.ask || 0) : (quote?.bid || 0);
  const effectiveDraftEntry = draft.orderType === 'market' ? liveEntry : (Number(draft.entryInput) || 0);
  const draftSlNum = Number(draft.slInput) || 0;
  const draftTpNum = Number(draft.tpInput) || 0;

  const sizing = useMemo(() => calcRiskPosition({
    equity: stats.equity,
    riskMode: draft.riskMode,
    riskValue: Number(draft.riskValue),
    fixedLots: Number(draft.fixedLots),
    side: draft.side,
    entryPrice: effectiveDraftEntry,
    slPrice: draftSlNum,
    tpPrice: draftTpNum,
    spec,
  }), [stats.equity, draft.riskMode, draft.riskValue, draft.fixedLots, draft.side, effectiveDraftEntry, draftSlNum, draftTpNum, spec]);

  // Place simulated order (synchronous ref commit prevents race with live rAF ticks)
  const handlePlaceOrder = useCallback((orderPayload) => {
    const res = placeReplayOrder(replayRef.current, orderPayload);
    if (!res.ok) {
      toast.error(res.error || 'Order rejected');
      return;
    }
    commitReplay(res.state);
    setDraft((cur) => ({ ...cur, slInput: '', tpInput: '', ...(cur.orderType !== 'market' ? { entryInput: '' } : {}) }));
    if (res.kind === 'position') {
      toast.success(`${orderPayload.side.toUpperCase()} ${orderPayload.volume.toFixed(2)} ${symbolId} @ ${res.position.openPrice.toFixed(spec.digits)}`);
    } else {
      toast.success(`${orderPayload.side.toUpperCase()} ${orderPayload.orderType.toUpperCase()} placed @ ${res.order.triggerPrice.toFixed(spec.digits)}`);
    }
  }, [commitReplay, symbolId, spec.digits]);

  const handleModifyPosition = useCallback((posId, patch) => {
    const res = modifyReplayPosition(replayRef.current, posId, patch);
    if (!res.ok) {
      toast.error(res.error || 'Could not modify position');
      return;
    }
    commitReplay(res.state);
  }, [commitReplay]);

  const handleMoveToBreakeven = useCallback((posId) => {
    const res = moveReplayToBreakeven(replayRef.current, posId);
    if (!res.ok) {
      toast.error(res.error || 'Position must be in profit to move to breakeven');
      return;
    }
    commitReplay(res.state);
    toast.success('Stop Loss moved to breakeven');
  }, [commitReplay]);

  const handleClosePosition = useCallback((posId, volume) => {
    const res = closeReplayPosition(replayRef.current, posId, { volume });
    if (!res.ok) {
      toast.error(res.error || 'Could not close position');
      return;
    }
    commitReplay(res.state);
    const p = res.closedTrade.pnlUsd;
    toast[p >= 0 ? 'success' : 'info'](`Closed · ${p >= 0 ? '+' : '-'}$${Math.abs(p).toFixed(2)}`);
  }, [commitReplay]);

  const handleCloseAll = useCallback(() => {
    const res = closeAllReplayPositions(replayRef.current);
    commitReplay(res.state);
    if (res.closedCount > 0) toast.info(`Closed ${res.closedCount} position${res.closedCount === 1 ? '' : 's'}`);
  }, [commitReplay]);

  const handleCancelOrder = useCallback((orderId) => {
    updateReplay((cur) => cancelReplayOrder(cur, orderId).state);
  }, [updateReplay]);

  const handleCancelAllOrders = useCallback(() => {
    updateReplay((cur) => cancelAllReplayOrders(cur).state);
  }, [updateReplay]);

  // Chart SL/TP pick & 1:2 bracket drop
  const handleTogglePick = useCallback((kind) => {
    setCutMode(false);
    setCutHover(null);
    setPickHover(null);
    setPickTarget((cur) => {
      if (cur?.kind === kind) return null;
      chart.cancelDrawing();
      if (kind === 'draft_sl') return { kind, label: 'Stop Loss', color: '#e5484d' };
      if (kind === 'draft_tp') return { kind, label: 'Take Profit', color: '#22a06b' };
      if (kind === 'draft_entry') return { kind, label: 'Trigger Price', color: '#d97706' };
      return null;
    });
  }, [chart]);

  const handleDropBracket = useCallback(() => {
    if (effectiveDraftEntry <= 0) return;
    const { topPrice, bottomPrice, span } = chart.getVisiblePriceRange();
    const res = defaultBracketPrices({
      side: draft.side,
      entryPrice: effectiveDraftEntry,
      spec,
      fallbackDigits: spec.digits,
      visibleSpan: span,
      topPrice,
      bottomPrice,
    });
    if (!res) return;
    setPickTarget(null);
    setPickHover(null);
    patchDraft({ slInput: res.slText, tpInput: res.tpText });
  }, [chart, draft.side, effectiveDraftEntry, spec, patchDraft]);

  const handleClearBracket = useCallback(() => {
    patchDraft({ slInput: '', tpInput: '' });
  }, [patchDraft]);

  // Chart pointer interaction for Pick SL/TP/Entry
  function handlePickPointerMove(e) {
    if (!pickTarget) return;
    const pt = chart.pixelToCandlePoint(e.clientX, e.clientY);
    if (!pt || !pt.price) {
      setPickHover(null);
      return;
    }
    const snapped = snapPriceToSpec(pt.price, spec, spec.digits);
    const estPnl = (pickTarget.kind === 'draft_sl' || pickTarget.kind === 'draft_tp') && effectiveDraftEntry > 0 && sizing.lots > 0
      ? estimateLevelPnl({
        side: draft.side,
        entryPrice: effectiveDraftEntry,
        targetPrice: snapped.value,
        valuePerUnit: replayValuePerUnit(symbolId, sizing.lots, snapped.value),
      })
      : null;
    setPickHover({
      y: pt.y,
      price: snapped.value,
      text: snapped.text,
      estPnl,
      paneWidth: pt.paneMain?.width || null,
    });
  }

  function handlePickClick(e) {
    if (!pickTarget) return;
    const pt = chart.pixelToCandlePoint(e.clientX, e.clientY);
    if (!pt || !pt.price) return;
    const snapped = snapPriceToSpec(pt.price, spec, spec.digits);
    if (pickTarget.kind === 'draft_sl') patchDraft({ slInput: snapped.text });
    else if (pickTarget.kind === 'draft_tp') patchDraft({ tpInput: snapped.text });
    else if (pickTarget.kind === 'draft_entry') patchDraft({ entryInput: snapped.text });
    setPickTarget(null);
    setPickHover(null);
  }

  // Chart pointer interaction for TradingView-style "Cut on Chart"
  function handleCutPointerMove(e) {
    if (!cutMode) return;
    const pt = chart.pixelToCandlePoint(e.clientX, e.clientY);
    if (!pt || pt.dataIndex == null || !pt.bar) {
      setCutHover(null);
      return;
    }
    setCutHover({
      x: pt.x,
      bar: pt.bar,
      dataIndex: pt.dataIndex,
    });
  }

  function handleCutClick(e) {
    if (!cutMode) return;
    const pt = chart.pixelToCandlePoint(e.clientX, e.clientY);
    if (!pt || pt.dataIndex == null || !pt.bar) return;
    const next = cutReplayAtIndex(replayRef.current, pt.dataIndex);
    resetTickQueue();
    setPlaying(false);
    setCutMode(false);
    setCutHover(null);
    setResumedBanner('');
    clearSavedReplaySession();
    commitReplay(next);
    setStartInput(toDateTimeLocalValue(pt.bar.timestamp));
    chart.setVisibleBars(next.bars.slice(0, next.cursorIndex + 1), next.symbolId, next.tfId);
    toast.success(`Replay cut at ${fmtReplayClock(pt.bar.timestamp)}`);
  }

  // Keep position, pending order, and draft lines synced on the KLineChart
  useEffect(() => {
    if (!chart.ready) return;
    const lines = [];
    const draftVpu = replayValuePerUnit(symbolId, sizing.lots, effectiveDraftEntry || quote?.mid);

    if (draft.orderType !== 'market' && Number(draft.entryInput) > 0) {
      lines.push({
        id: 'draft_entry',
        price: Number(draft.entryInput),
        color: '#d97706',
        dashed: true,
        draggable: true,
        clearable: true,
        meta: {
          kind: 'draft_entry',
          prefix: `${draft.side.toUpperCase()} ${draft.orderType.toUpperCase()}`,
          digits: spec.digits,
          color: '#d97706',
        },
      });
    }
    if (draftSlNum > 0) {
      lines.push({
        id: 'draft_sl',
        price: draftSlNum,
        color: '#e5484d',
        dashed: true,
        draggable: true,
        clearable: true,
        meta: {
          kind: 'draft_sl',
          side: draft.side,
          entryPrice: effectiveDraftEntry,
          lots: sizing.lots,
          valuePerUnit: draftVpu,
          digits: spec.digits,
          currencyPrefix: '$',
          color: '#e5484d',
        },
      });
    }
    if (draftTpNum > 0) {
      lines.push({
        id: 'draft_tp',
        price: draftTpNum,
        color: '#22a06b',
        dashed: true,
        draggable: true,
        clearable: true,
        meta: {
          kind: 'draft_tp',
          side: draft.side,
          entryPrice: effectiveDraftEntry,
          slPrice: draftSlNum,
          lots: sizing.lots,
          valuePerUnit: draftVpu,
          digits: spec.digits,
          currencyPrefix: '$',
          color: '#22a06b',
        },
      });
    }

    for (const pos of replay.positions) {
      const color = pos.side === 'buy' ? '#22a06b' : '#e5484d';
      const curClose = pos.side === 'buy' ? quote?.bid : quote?.ask;
      const vpu = replayValuePerUnit(pos.symbol, pos.volume, curClose || pos.openPrice);
      const floatPnl = estimateLevelPnl({
        side: pos.side,
        entryPrice: pos.openPrice,
        targetPrice: curClose || pos.openPrice,
        valuePerUnit: vpu,
      });
      const pnlStr = floatPnl != null ? `${floatPnl >= 0 ? '+' : '-'}$${Math.abs(floatPnl).toFixed(2)}` : '';
      lines.push({
        id: `pos_entry_${pos.id}`,
        price: pos.openPrice,
        color,
        dashed: false,
        draggable: false,
        label: `${pos.side.toUpperCase()} ${pos.volume.toFixed(2)} · ${pnlStr}`,
        meta: { kind: 'pos_entry', posId: pos.id, color, digits: spec.digits },
      });
      if (pos.sl > 0) {
        lines.push({
          id: `pos_sl_${pos.id}`,
          price: pos.sl,
          color: '#e5484d',
          dashed: true,
          draggable: true,
          clearable: true,
          meta: {
            kind: 'pos_sl',
            posId: pos.id,
            side: pos.side,
            entryPrice: pos.openPrice,
            currentPrice: curClose || pos.openPrice,
            lots: pos.volume,
            valuePerUnit: vpu,
            digits: spec.digits,
            currencyPrefix: '$',
            color: '#e5484d',
          },
        });
      }
      if (pos.tp > 0) {
        lines.push({
          id: `pos_tp_${pos.id}`,
          price: pos.tp,
          color: '#22a06b',
          dashed: true,
          draggable: true,
          clearable: true,
          meta: {
            kind: 'pos_tp',
            posId: pos.id,
            side: pos.side,
            entryPrice: pos.openPrice,
            currentPrice: curClose || pos.openPrice,
            lots: pos.volume,
            valuePerUnit: vpu,
            digits: spec.digits,
            currencyPrefix: '$',
            color: '#22a06b',
          },
        });
      }
    }

    for (const ord of replay.pendingOrders) {
      lines.push({
        id: `ord_${ord.id}`,
        price: ord.triggerPrice,
        color: '#d97706',
        dashed: true,
        draggable: false,
        clearable: true,
        label: `${ord.side.toUpperCase()} ${ord.orderType.toUpperCase()} ${ord.volume.toFixed(2)}`,
        meta: { kind: 'pending_order', orderId: ord.id, color: '#d97706', digits: spec.digits },
      });
    }

    chart.syncPositionLines(lines, {
      onDragEnd: (meta, nextPrice) => {
        if (!Number.isFinite(nextPrice) || nextPrice <= 0) return;
        const snapped = snapPriceToSpec(nextPrice, spec, spec.digits);
        if (meta.kind === 'draft_sl') patchDraft({ slInput: snapped.text });
        else if (meta.kind === 'draft_tp') patchDraft({ tpInput: snapped.text });
        else if (meta.kind === 'draft_entry') patchDraft({ entryInput: snapped.text });
        else if (meta.kind === 'pos_sl' && meta.posId) handleModifyPosition(meta.posId, { sl: snapped.value });
        else if (meta.kind === 'pos_tp' && meta.posId) handleModifyPosition(meta.posId, { tp: snapped.value });
      },
      onClear: (meta) => {
        if (meta.kind === 'draft_sl') patchDraft({ slInput: '' });
        else if (meta.kind === 'draft_tp') patchDraft({ tpInput: '' });
        else if (meta.kind === 'draft_entry') patchDraft({ entryInput: '' });
        else if (meta.kind === 'pos_sl' && meta.posId) handleModifyPosition(meta.posId, { sl: 0 });
        else if (meta.kind === 'pos_tp' && meta.posId) handleModifyPosition(meta.posId, { tp: 0 });
        else if (meta.kind === 'pending_order' && meta.orderId) handleCancelOrder(meta.orderId);
      },
    });
  }, [
    chart,
    symbolId,
    quote,
    spec,
    draft,
    draftSlNum,
    draftTpNum,
    effectiveDraftEntry,
    sizing.lots,
    replay.positions,
    replay.pendingOrders,
    patchDraft,
    handleModifyPosition,
    handleCancelOrder,
  ]);

  // Sync closed trade entry/exit markers
  useEffect(() => {
    if (!chart.ready) return;
    chart.syncTradeMarkers(replay.closedTrades, showTradeMarkers);
  }, [chart, replay.closedTrades, showTradeMarkers]);

  // Global keyboard shortcuts (Space, ArrowRight, Shift+ArrowRight, 1-6 speed, B/S side, Shift+B/S/C instant execution, Esc)
  useEffect(() => {
    function onKeyDown(e) {
      if (saveOpen) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

      if (e.key === 'Escape') {
        if (cutMode) {
          setCutMode(false);
          setCutHover(null);
        }
        if (pickTarget) {
          setPickTarget(null);
          setPickHover(null);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlaying(false);
        handleStep(e.shiftKey ? 5 : 1);
      } else if (e.key >= '1' && e.key <= String(REPLAY_SPEEDS.length)) {
        const sp = REPLAY_SPEEDS[Number(e.key) - 1];
        if (sp) setSpeedId(sp.id);
      } else if (e.shiftKey && (e.key === 'B' || e.key === 'b')) {
        e.preventDefault();
        const lots = sizing.lots > 0 ? sizing.lots : (Number(draft.fixedLots) || 0.1);
        if (quote && lots > 0) {
          const validSl = draftSlNum > 0 && draftSlNum < quote.ask ? draftSlNum : 0;
          const validTp = draftTpNum > 0 && draftTpNum > quote.ask ? draftTpNum : 0;
          handlePlaceOrder({ side: 'buy', orderType: 'market', volume: lots, entryPrice: quote.ask, sl: validSl, tp: validTp });
        }
      } else if (e.shiftKey && (e.key === 'S' || e.key === 's')) {
        e.preventDefault();
        const lots = sizing.lots > 0 ? sizing.lots : (Number(draft.fixedLots) || 0.1);
        if (quote && lots > 0) {
          const validSl = draftSlNum > 0 && draftSlNum > quote.bid ? draftSlNum : 0;
          const validTp = draftTpNum > 0 && draftTpNum < quote.bid ? draftTpNum : 0;
          handlePlaceOrder({ side: 'sell', orderType: 'market', volume: lots, entryPrice: quote.bid, sl: validSl, tp: validTp });
        }
      } else if (e.shiftKey && (e.key === 'C' || e.key === 'c')) {
        e.preventDefault();
        handleCloseAll();
      } else if (e.key === 'b' || e.key === 'B') {
        patchDraft({ side: 'buy' });
      } else if (e.key === 's' || e.key === 'S') {
        patchDraft({ side: 'sell' });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveOpen, cutMode, pickTarget, handleStep, patchDraft, quote, sizing.lots, draft.fixedLots, draftSlNum, draftTpNum, handlePlaceOrder, handleCloseAll]);

  // Drawing note focus
  useEffect(() => {
    if (!chart.selected) {
      setNoteOpen(false);
      return;
    }
    if (chart.selected.editTick > 0) setNoteOpen(true);
    else setNoteOpen(false);
  }, [chart.selected?.id, chart.selected?.editTick]);

  useEffect(() => {
    if (!noteOpen) return undefined;
    const raf = window.requestAnimationFrame(() => {
      noteInputRef.current?.focus();
      noteInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [noteOpen, chart.selected?.id, chart.selected?.editTick]);

  // Save session to Strategy Lab
  const openSaveModal = useCallback(() => {
    setPlaying(false);
    const defaultName = `${symbolId} ${tfId} Replay · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    setSaveName(defaultName);
    setSaveError('');
    setSaveOpen(true);
  }, [symbolId, tfId]);

  async function submitSave(e) {
    e.preventDefault();
    if (saving) return;
    const clean = saveName.trim();
    if (!clean) {
      setSaveError('Please enter a name for this replay strategy.');
      return;
    }
    if (replay.closedTrades.length === 0) {
      setSaveError('Close at least one simulated trade before saving to Strategy Lab.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const payload = buildReplayBacktestPayload({ name: clean, state: replay });
      const created = await createBacktest(payload);
      clearSavedReplaySession();
      toast.success('Replay session saved to Strategy Lab');
      setSaveOpen(false);
      navigate(`${V2_DASHBOARD}/strategy-lab/${created.id}`);
    } catch (err) {
      setSaveError(err?.message || 'Could not save replay session.');
    } finally {
      setSaving(false);
    }
  }

  const barsAdvanced = Math.max(0, replay.cursorIndex - replay.startIndex);
  const barsRemaining = Math.max(0, replay.bars.length - 1 - replay.cursorIndex);
  const totalReplaySpan = Math.max(1, barsAdvanced + barsRemaining);
  const progressPct = Math.min(100, Math.round((barsAdvanced / totalReplaySpan) * 100));
  const canEditSession = replay.positions.length === 0 && replay.pendingOrders.length === 0 && replay.closedTrades.length === 0;
  const atEnd = replay.bars.length === 0 || replay.cursorIndex >= replay.bars.length - 1;

  return (
    <div className={`rp-page${full ? ' rp-page--full' : ''}`}>
      {/* Row 1: Market, Timeframe, Indicators, and Save CTA */}
      <header className="rp-topbar">
        <div className="rp-topbar__left">
          <Button size="sm" onClick={() => navigate(`${V2_DASHBOARD}/strategy-lab`)}>
            <LuArrowLeft aria-hidden="true" />
            Strategy Lab
          </Button>

          <Menu
            label="Symbol"
            align="start"
            className="rp-symmenu"
            trigger={(
              <span className="rp-drop">
                <strong>{sym.label}</strong>
                <LuChevronDown className="rp-drop__chev" aria-hidden="true" />
              </span>
            )}
          >
            {CHART_SYMBOLS.map((s) => (
              <MenuItem key={s.id} onClick={() => handleSymbolChange(s.id)}>
                <span className="rp-symitem">
                  <strong>{s.label}</strong>
                  <span className="rp-symitem__name">{s.name}</span>
                  {s.id === symbolId ? <LuCheck aria-hidden="true" /> : null}
                </span>
              </MenuItem>
            ))}
          </Menu>

          <Seg
            label="Timeframe"
            options={TIMEFRAMES.map((t) => ({ id: t.id, label: t.label }))}
            value={tfId}
            onChange={handleTimeframeChange}
          />

          <Seg
            label="Chart type"
            options={CHART_TYPES}
            value={chart.chartType}
            onChange={chart.setChartType}
          />

          <Menu
            label="Indicators"
            trigger={(
              <span className="rp-drop">
                Indicators{chart.indicators.length ? ` (${chart.indicators.length})` : ''}
                <LuChevronDown className="rp-drop__chev" aria-hidden="true" />
              </span>
            )}
          >
            {INDICATORS.map((n) => (
              <MenuCheckboxItem key={n} checked={chart.indicators.includes(n)} onChange={() => chart.toggleIndicator(n)}>
                {n}
              </MenuCheckboxItem>
            ))}
            <MenuSeparator />
            <MenuCheckboxItem checked={chart.showVolume} onChange={chart.toggleVolume}>Volume</MenuCheckboxItem>
            <MenuCheckboxItem checked={showTradeMarkers} onChange={setShowTradeMarkers}>Trade markers</MenuCheckboxItem>
            <MenuCheckboxItem checked={autoFollow} onChange={setAutoFollow}>Follow latest candle</MenuCheckboxItem>
          </Menu>
        </div>

        <div className="rp-topbar__right">
          <Button
            size="sm"
            variant="primary"
            disabled={replay.closedTrades.length === 0}
            title={replay.closedTrades.length === 0 ? 'Close at least 1 simulated trade to save' : 'Save session to Strategy Lab'}
            onClick={openSaveModal}
          >
            <LuSave aria-hidden="true" />
            Save session{replay.closedTrades.length > 0 ? ` (${replay.closedTrades.length})` : ''}
          </Button>

          <IconButton
            label={ticketOpen ? 'Hide order panel' : 'Show order panel'}
            active={ticketOpen}
            onClick={() => setTicketOpen((v) => !v)}
          >
            {ticketOpen ? <LuPanelRightClose aria-hidden="true" /> : <LuPanelRightOpen aria-hidden="true" />}
          </IconButton>

          <IconButton label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => setFull((v) => !v)}>
            {full ? <LuMinimize2 aria-hidden="true" /> : <LuMaximize2 aria-hidden="true" />}
          </IconButton>
        </div>
      </header>

      {/* Row 2: Replay Date/Time Travel & Playback Transport Bar */}
      <section className="rp-controls v2-glass" aria-label="Bar replay playback controls">
        <form className="rp-dateform" onSubmit={handleJumpToInput}>
          <label className="rp-dateform__label" htmlFor="rp-start-datetime">
            <LuCalendar aria-hidden="true" />
            <span>Start time</span>
          </label>
          <input
            id="rp-start-datetime"
            type="datetime-local"
            className="rp-dateinput"
            value={startInput}
            max={toDateTimeLocalValue(Date.now())}
            onChange={(e) => setStartInput(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={loading}>
            {loading ? 'Loading…' : 'Jump'}
          </Button>
        </form>

        <Menu
          label="Quick jump presets"
          trigger={(
            <span className="rp-drop">
              Presets
              <LuChevronDown className="rp-drop__chev" aria-hidden="true" />
            </span>
          )}
        >
          {JUMP_PRESETS.map((p) => (
            <MenuItem key={p.id} onClick={() => handleQuickPreset(p.days)}>
              {p.label}
            </MenuItem>
          ))}
        </Menu>

        <button
          type="button"
          className={`rp-cutbtn${cutMode ? ' is-active' : ''}`}
          aria-pressed={cutMode}
          disabled={loading || replay.bars.length < 2}
          onClick={() => {
            setPlaying(false);
            setPickTarget(null);
            setPickHover(null);
            chart.cancelDrawing();
            setCutHover(null);
            setCutMode((v) => !v);
          }}
          title="Click any bar on the chart to cut future candles and replay from there"
        >
          <LuScissors aria-hidden="true" />
          <span>{cutMode ? 'Cancel cut' : 'Cut on chart'}</span>
        </button>

        <span className="rp-controls__sep" aria-hidden="true" />

        <div className="rp-transport" role="group" aria-label="Replay transport">
          <button
            type="button"
            className={`rp-playbtn${playing ? ' is-playing' : ''}`}
            disabled={loading || atEnd}
            onClick={() => setPlaying((p) => !p)}
            title="Play / Pause (Space)"
          >
            {playing ? <LuPause aria-hidden="true" /> : <LuPlay aria-hidden="true" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            className="rp-stepbtn"
            disabled={loading || atEnd}
            onClick={() => {
              setPlaying(false);
              handleStep(1);
            }}
            title="Next candle (Right Arrow)"
          >
            <LuSkipForward aria-hidden="true" />
            <span>+1</span>
          </button>

          <button
            type="button"
            className="rp-stepbtn"
            disabled={loading || atEnd}
            onClick={() => {
              setPlaying(false);
              handleStep(5);
            }}
            title="Step forward 5 candles (Shift + Right Arrow)"
          >
            <LuFastForward aria-hidden="true" />
            <span>+5</span>
          </button>

          <button
            type="button"
            className="rp-stepbtn"
            disabled={loading || atEnd}
            onClick={() => {
              setPlaying(false);
              handleStep(25);
            }}
            title="Fast-forward 25 candles"
          >
            <span>+25</span>
          </button>

          <Menu
            label="Jump to trading session"
            trigger={(
              <span className="rp-drop">
                <LuClock className="rp-drop__icon" aria-hidden="true" />
                Session
                <LuChevronDown className="rp-drop__chev" aria-hidden="true" />
              </span>
            )}
          >
            {SESSION_JUMPS.map((j) => (
              <MenuItem key={j.id} onClick={() => void handleJumpToSession(j.id)}>
                <span className="rp-symitem">
                  <strong>{j.label}</strong>
                  <span className="rp-symitem__name">{j.hint}</span>
                </span>
              </MenuItem>
            ))}
          </Menu>

          <Seg
            label="Candle motion mode"
            options={REPLAY_MODES}
            value={replayMode}
            onChange={handleReplayModeChange}
          />

          <Seg
            label="Replay speed"
            options={REPLAY_SPEEDS.map((s) => ({ id: s.id, label: s.label }))}
            value={speedId}
            onChange={setSpeedId}
          />

          <button
            type="button"
            className="rp-stepbtn"
            disabled={loading || !replay.bars.length}
            onClick={handleResetSession}
            title="Reset trades and jump back to start point"
          >
            <LuRotateCcw aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <div className="rp-clock">
          <span className="rp-clock__ts rp-num">
            {playing && replayMode === 'live' ? <span className="rp-livedot" aria-hidden="true" /> : null}
            {fmtReplayClock(currentBar?.timestamp)}
          </span>
          <span className="rp-clock__meta rp-num">
            {loading
              ? 'Loading candles…'
              : replay.formingBar
                ? `Forming ${Math.round((replay.formingProgress || 0) * 100)}%${subFeedTf ? ` · Real ${subFeedTf}` : ''} · +${barsAdvanced} bars`
                : `${replayMode === 'live' ? (subFeedTf ? `Real ${subFeedTf} ticks` : 'Live ticks') : 'Bar mode'} · +${barsAdvanced} bars · ${barsRemaining} ahead${loadingMore ? ' (+loading)' : ''}`}
          </span>
        </div>

        <div className="rp-progress" role="progressbar" aria-label="Replay progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
          <span className="rp-progress__fill" style={{ width: `${progressPct}%` }} />
        </div>
      </section>

      {resumedBanner ? (
        <div className="rp-banner rp-banner--info" role="status">
          <span>{resumedBanner}</span>
          <div className="rp-banner__acts">
            <Button size="sm" onClick={handleResetSession}>Start fresh</Button>
            <button type="button" className="rp-iconbtn" aria-label="Dismiss resumed notice" onClick={() => setResumedBanner('')}>
              <LuX aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="rp-banner rp-banner--err" role="alert">
          <span>{loadError}</span>
          <div className="rp-banner__acts">
            <Button size="sm" onClick={() => handleQuickPreset(7)}>Jump to 1W ago</Button>
            {tfId !== '15m' ? <Button size="sm" onClick={() => handleTimeframeChange('15m')}>Switch to 15m</Button> : null}
          </div>
        </div>
      ) : null}

      {loadNotice && !loadError ? (
        <div className="rp-banner rp-banner--info" role="status">
          <span>{loadNotice}</span>
          <button type="button" className="rp-iconbtn" aria-label="Dismiss notice" onClick={() => setLoadNotice('')}>
            <LuX aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Main workspace: Drawing rail + Replay chart + Paper Order Ticket */}
      <div className="rp-workspace">
        <div className="rp-tools v2-glass" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
          <IconButton label="Cursor" active={!chart.activeTool} onClick={chart.cancelDrawing}>
            <LuMousePointer2 aria-hidden="true" />
          </IconButton>
          {TOOL_GROUPS.map((g) => (
            <IconButton
              key={g.id}
              label={g.label}
              active={openGroup === g.id}
              aria-haspopup="true"
              aria-expanded={openGroup === g.id}
              onClick={() => setOpenGroup((cur) => (cur === g.id ? null : g.id))}
            >
              {g.icon}
            </IconButton>
          ))}
          <span className="rp-tools__sep" />
          <IconButton label="Magnet mode" active={chart.magnet} onClick={() => chart.setMagnet(!chart.magnet)}>
            <LuMagnet aria-hidden="true" />
          </IconButton>
          <IconButton label={chart.locked ? 'Unlock drawings' : 'Lock drawings'} active={chart.locked} onClick={() => chart.setLocked(!chart.locked)}>
            {chart.locked ? <LuLock aria-hidden="true" /> : <LuLockOpen aria-hidden="true" />}
          </IconButton>
          <IconButton label={chart.hidden ? 'Show drawings' : 'Hide drawings'} active={chart.hidden} onClick={() => chart.setHidden(!chart.hidden)}>
            {chart.hidden ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
          </IconButton>
          <IconButton label="Clear drawings" onClick={chart.removeAllDrawings}>
            <LuTrash2 aria-hidden="true" />
          </IconButton>

          {openGroup ? (
            <div className="rp-fly" role="menu" aria-label={TOOL_GROUPS.find((g) => g.id === openGroup)?.label}>
              {TOOL_GROUPS.find((g) => g.id === openGroup)?.tools.map(([name, label]) => (
                <button
                  key={name}
                  type="button"
                  role="menuitem"
                  className="rp-fly__item"
                  onClick={() => {
                    setOpenGroup(null);
                    setCutMode(false);
                    setPickTarget(null);
                    chart.startDrawing(name);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className={`rp-chartwrap v2-glass${cutMode ? ' is-cutting' : ''}${pickTarget ? ' is-picking' : ''}`}>
          <div ref={containerRef} className="rp-chart" data-testid="replay-kline-chart" />

          {loading ? (
            <div className="rp-loading" role="status" aria-live="polite">
              Loading historical {symbolId} {tfId} candles…
            </div>
          ) : null}

          {/* Cut-on-chart interactive vertical slicer */}
          {cutMode ? (
            <>
              <div
                className="rp-cut-layer"
                onPointerMove={handleCutPointerMove}
                onPointerLeave={() => setCutHover(null)}
                onClick={handleCutClick}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setCutMode(false);
                  setCutHover(null);
                }}
              >
                {cutHover ? (
                  <>
                    <div className="rp-cut-veil" style={{ left: `${cutHover.x}px` }} />
                    <div className="rp-cut-line" style={{ left: `${cutHover.x}px` }}>
                      <span className="rp-cut-pill rp-num">
                        <LuScissors aria-hidden="true" />
                        {fmtReplayClock(cutHover.bar?.timestamp)}
                      </span>
                    </div>
                  </>
                ) : null}
              </div>
              <div className="rp-hud" role="status" aria-live="polite">
                <LuScissors aria-hidden="true" />
                <span>Click any candle to cut future bars and start replay from there</span>
                <button
                  type="button"
                  className="rp-hud__cancel"
                  onClick={() => {
                    setCutMode(false);
                    setCutHover(null);
                  }}
                >
                  Cancel (Esc)
                </button>
              </div>
            </>
          ) : null}

          {/* Pick SL / TP / Entry on chart overlay */}
          {pickTarget ? (
            <>
              <div
                className="rp-pick-layer"
                onPointerMove={handlePickPointerMove}
                onPointerLeave={() => setPickHover(null)}
                onClick={handlePickClick}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPickTarget(null);
                  setPickHover(null);
                }}
              >
                {pickHover ? (
                  <div
                    className="rp-pick-line"
                    style={{
                      top: `${pickHover.y}px`,
                      '--pick-color': pickTarget.color,
                    }}
                  >
                    <span className="rp-pick-pill rp-num">
                      {pickTarget.label} · {pickHover.text}
                      {pickHover.estPnl != null ? ` (${pickHover.estPnl >= 0 ? '+' : '-'}$${Math.abs(pickHover.estPnl).toFixed(2)})` : ''}
                    </span>
                  </div>
                ) : null}
              </div>
              <div className="rp-hud" role="status" aria-live="polite">
                <LuCrosshair style={{ color: pickTarget.color }} aria-hidden="true" />
                <span>Click chart to set <strong>{pickTarget.label}</strong></span>
                <button
                  type="button"
                  className="rp-hud__cancel"
                  onClick={() => {
                    setPickTarget(null);
                    setPickHover(null);
                  }}
                >
                  Cancel (Esc)
                </button>
              </div>
            </>
          ) : null}

          {/* Selected drawing toolbar */}
          {chart.selected ? (
            <div className="rp-stylewrap">
              <div className="rp-style" role="group" aria-label="Selected drawing style">
                <button
                  type="button"
                  className={`rp-notebtn${noteOpen || chart.selected.note?.trim() ? ' is-active' : ''}`}
                  onClick={() => setNoteOpen((v) => !v)}
                >
                  <LuStickyNote aria-hidden="true" />
                  <span>{chart.selected.note?.trim() || 'Note'}</span>
                </button>
                <span className="rp-style__sep" />
                {COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className="rp-swatch"
                    style={{ background: col }}
                    aria-label={`Color ${col}`}
                    onClick={() => chart.styleSelected({ color: col })}
                  />
                ))}
                <span className="rp-style__sep" />
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="rp-wbtn"
                    onClick={() => chart.styleSelected({ size: n })}
                  >
                    {n}px
                  </button>
                ))}
                <IconButton label="Delete drawing" onClick={chart.removeSelected}>
                  <LuX aria-hidden="true" />
                </IconButton>
              </div>
              {noteOpen ? (
                <div className="rp-notepop" role="group" aria-label="Drawing note editor">
                  <div className="rp-notepop__row">
                    <input
                      ref={noteInputRef}
                      type="text"
                      className="rp-noteinput"
                      value={chart.selected.note || ''}
                      maxLength={80}
                      placeholder="Label (e.g. OB, FVG, Liquidity)"
                      onChange={(e) => chart.setSelectedNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          e.preventDefault();
                          setNoteOpen(false);
                        }
                      }}
                    />
                    <button type="button" className="rp-iconbtn" aria-label="Done" onClick={() => setNoteOpen(false)}>
                      <LuCheck aria-hidden="true" />
                    </button>
                  </div>
                  <div className="rp-chips">
                    {NOTE_PRESETS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={`rp-chip${chart.selected.note === tag ? ' is-active' : ''}`}
                        onClick={() => {
                          chart.setSelectedNote(tag);
                          setNoteOpen(false);
                        }}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {ticketOpen ? (
          <ReplayOrderPanel
            symbolId={symbolId}
            quote={quote}
            spec={spec}
            stats={stats}
            draft={draft}
            sizing={sizing}
            pickTarget={pickTarget}
            initialBalance={initialBalance}
            spreadEnabled={spreadEnabled}
            canEditSession={canEditSession}
            onDraftChange={patchDraft}
            onTogglePick={handleTogglePick}
            onDropBracket={handleDropBracket}
            onClearBracket={handleClearBracket}
            onPlaceOrder={handlePlaceOrder}
            onInitialBalanceChange={handleInitialBalanceChange}
            onSpreadToggle={handleSpreadToggle}
            onClosePanel={handleCloseOrderPanel}
          />
        ) : null}
      </div>

      {/* Bottom Replay Positions, Orders, Closed Trades & Stats Dock */}
      <ReplayDock
        state={replay}
        quote={quote}
        spec={spec}
        stats={stats}
        onModifyPosition={handleModifyPosition}
        onMoveToBreakeven={handleMoveToBreakeven}
        onClosePosition={handleClosePosition}
        onCloseAll={handleCloseAll}
        onCancelOrder={handleCancelOrder}
        onCancelAllOrders={handleCancelAllOrders}
        onOpenSave={openSaveModal}
      />

      {/* Save Replay Session into Strategy Lab */}
      <Modal
        open={saveOpen}
        onClose={() => !saving && setSaveOpen(false)}
        title="Save Replay Session to Strategy Lab"
        footer={(
          <>
            <Button onClick={() => setSaveOpen(false)} disabled={saving}>Cancel</Button>
            <Button variant="primary" type="submit" form={SAVE_FORM_ID} disabled={saving}>
              {saving ? 'Saving…' : 'Save & Open Report'}
            </Button>
          </>
        )}
      >
        <form id={SAVE_FORM_ID} className="rp-saveform" onSubmit={submitSave}>
          <Field label="Strategy name">
            <Input
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="e.g. XAUUSD London Sweep · Manual Replay"
              maxLength={120}
              data-autofocus
            />
          </Field>

          <div className="rp-savesum">
            <div>
              <span>Symbol · TF</span>
              <strong>{symbolId} · {tfId}</strong>
            </div>
            <div>
              <span>Closed Trades</span>
              <strong className="rp-num">{stats.totalTrades} ({stats.wins}W / {stats.losses}L)</strong>
            </div>
            <div>
              <span>Realized P&amp;L</span>
              <strong className="rp-num" data-tone={stats.realizedPnl >= 0 ? 'good' : 'bad'}>
                {stats.realizedPnl >= 0 ? '+' : '-'}${Math.abs(stats.realizedPnl).toFixed(2)}
              </strong>
            </div>
            <div>
              <span>Win Rate · PF</span>
              <strong className="rp-num">
                {stats.winRate}% · {stats.profitFactorInfinite ? '∞' : (stats.profitFactor?.toFixed(2) ?? '—')}
              </strong>
            </div>
          </div>

          {replay.positions.length > 0 ? (
            <p className="rp-savehint">
              Note: {replay.positions.length} open position{replay.positions.length === 1 ? ' is' : 's are'} excluded — only closed trades are saved to the strategy report.
            </p>
          ) : null}

          {saveError ? <p className="rp-ticket__warn" role="alert">{saveError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
