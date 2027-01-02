import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { V2_BASE } from '../../../lib/basePath';
import { toast } from 'react-toastify';
import {
  LuActivity, LuCheck, LuChevronDown, LuCrosshair, LuEye, LuEyeOff, LuHistory, LuLock, LuLockOpen, LuMagnet, LuMaximize2, LuMinimize2,
  LuMousePointer2, LuPanelRightClose, LuPanelRightOpen, LuPlus, LuSettings, LuStickyNote, LuTrash2, LuWallet, LuX,
} from 'react-icons/lu';
import { getUserId } from '../../../api/auth';
import { useOptionalAppData } from '../../../context/AppDataContext';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { useTheme } from '../../../context/ThemeContext';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import useKlineChart from '../../../hooks/useKlineChart';
import { liveTickTimingForSpeed } from '../../../lib/backtestReplay/replayTicks';
import { rowPnl } from '../../../lib/calendarCells';
import { todayString } from '../../../lib/calendarView';
import { CHART_BG_PRESETS, toColorInputValue } from '../../../lib/chart/chartAppearance';
import { DRAWING_TOOL_GROUPS, drawingToolsInGroup } from '../../../lib/chart/drawingTools';
import { CHART_SYMBOLS, DEFAULT_CHART_SYMBOL, DEFAULT_TIMEFRAME, TIMEFRAMES, chartSymbol, isChartSymbol, isTimeframe, timeframe } from '../../../lib/chart/markets';
import { formatReplayClock } from '../../../lib/chart/chartReplay';
import { ESCAPE_LAYER_SELECTOR, effectiveChartType, guardHandlers, isReplayEngaged, shouldExitReplayOnEscape } from '../../../lib/chart/replayGuards';
import {
  calcRiskPosition,
  defaultBracketPrices,
  estimateLevelPnl,
  inferPositionValuePerUnit,
  snapPriceToSpec,
  symbolMatchesChart,
  validateLiveStopLevel,
} from '../../../lib/terminalRisk';
import useChartTokens from '../../lib/useChartTokens';
import { V2_DASHBOARD } from '../../shell/nav';
import ConfirmModal from '../../ui/ConfirmModal';
import { IconButton } from '../../ui/IconButton';
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from '../../ui/Menu';
import Seg from '../../ui/Seg';
import ChartReplayBar from './ChartReplayBar';
import ChartReplayModal from './ChartReplayModal';
import DrawingToolFlyout from './DrawingToolFlyout';
import FootprintLayer from './FootprintLayer';
import { DrawingGroupIcon } from './drawingToolIcons';
import OrderTicketPanel from './OrderTicketPanel';
import PositionsDock from './PositionsDock';
import TerminalUnlockModal from './TerminalUnlockModal';
import useTradingTerminal from './useTradingTerminal';
import './chart.css';

const CHART_TYPES = [
  { id: 'candle_solid', label: 'Candles' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'footprint', label: 'Footprint' },
];
const INDICATORS = ['MA', 'EMA', 'BOLL', 'RSI', 'MACD'];
const COLORS = ['#0f9f6e', '#2563eb', '#0d9488', '#22a06b', '#f59e0b', '#e5484d', '#ec4899', '#9ca3af'];
const DRAWING_NOTE_PRESETS = ['POI', 'OB', 'FVG', 'BSL', 'SSL', 'BOS', 'CHoCH', 'EQH', 'EQL', 'Liquidity'];

function readParams() {
  const q = new URLSearchParams(window.location.search);
  const sym = q.get('symbol');
  const tf = q.get('tf');
  return { symbol: isChartSymbol(sym) ? sym : DEFAULT_CHART_SYMBOL, tf: isTimeframe(tf) ? tf : DEFAULT_TIMEFRAME };
}

export default function ChartPage({ analyzeOnly = false }) {
  const navigate = useNavigate();
  const initial = useMemo(readParams, []);
  const [symbolId, setSymbolId] = useState(initial.symbol);
  const [tfId, setTfId] = useState(initial.tf);
  const [full, setFull] = useState(false);
  const [openGroup, setOpenGroup] = useState(null);
  const [unlockModal, setUnlockModal] = useState({ open: false, mode: 'unlock', accountId: '' });
  const [ticketOpen, setTicketOpen] = useState(true);
  const [confirmEnabled, setConfirmEnabled] = useState(true);
  const [confirmClearDrawings, setConfirmClearDrawings] = useState(false);
  const [showBidAsk, setShowBidAsk] = useState(true);
  const [topSlot, setTopSlot] = useState(null);
  const [ticketDraft, setTicketDraft] = useState({
    side: 'buy',
    orderKind: 'market',
    fixedLots: '0.01',
    entryInput: '',
    slInput: '',
    tpInput: '',
  });
  const [pickTarget, setPickTarget] = useState(null); // { kind, label, color, ticket?, ... }
  const [pickHover, setPickHover] = useState(null); // { y, price, text, estPnl, invalidMsg }
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState('1');
  const [replayModalTs, setReplayModalTs] = useState(null);
  const [replayHover, setReplayHover] = useState(null);
  const [pendingModify, setPendingModify] = useState(null); // { pos, field, nextPrice, prevPrice, lineId, estPnl, nextSl, nextTp }
  const [noteOpen, setNoteOpen] = useState(false);
  const bodyRef = useRef(null);
  const containerRef = useRef(null);
  const entryDragRef = useRef(null);
  const replaySelectDragRef = useRef(null);
  const noteInputRef = useRef(null);

  useEffect(() => {
    setTopSlot(document.getElementById('v2-top-terminal-slot'));
  }, []);
  const appData = useOptionalAppData();
  const { isDark } = useTheme();
  const tokens = useChartTokens();
  const { limit: planLimit } = useEntitlements();
  const planLimits = useMemo(
    () => ({ layouts: planLimit('chart_layouts'), indicators: planLimit('chart_indicators') }),
    [planLimit],
  );
  const c = useKlineChart({ containerRef, symbolId, tfId, userId: getUserId(), tokens, isDark, planLimits });
  const newsBriefAccountId = appData?.activeAccountId || appData?.tradingAccounts?.[0]?.id || '';
  const term = useTradingTerminal({ symbolId, newsBriefAccountId, enabled: !analyzeOnly });
  const sym = chartSymbol(symbolId);

  const patchDraft = useCallback((patch) => {
    setTicketDraft((cur) => ({ ...cur, ...patch }));
  }, []);

  // Reset price inputs & active chart picker when switching chart symbol or disconnecting
  useEffect(() => {
    setTicketDraft((cur) => ({ ...cur, entryInput: '', slInput: '', tpInput: '' }));
    setPickTarget(null);
    setPickHover(null);
    setPendingModify(null);
  }, [symbolId]);

  useEffect(() => {
    if (!term.connected) {
      setPickTarget(null);
      setPickHover(null);
      setPendingModify(null);
    }
  }, [term.connected]);

  const replayActive = c.replay?.phase === 'active';
  const replaySelecting = c.replay?.phase === 'select';
  const replayEngaged = isReplayEngaged(c.replay?.phase);
  const { getReplayPhase } = c;
  // Read at call time so handlers from an earlier render are blocked too.
  const chartTradingBlocked = useCallback(() => isReplayEngaged(getReplayPhase()), [getReplayPhase]);

  useEffect(() => {
    if (!replayEngaged) return;
    entryDragRef.current = null;
    setPickTarget(null);
    setPickHover(null);
    setPendingModify(null);
  }, [replayEngaged]);

  useEffect(() => {
    setReplayPlaying(false);
    setReplayHover(null);
    setReplayModalTs(null);
  }, [symbolId, tfId]);

  useEffect(() => {
    if (!replayActive) setReplayPlaying(false);
  }, [replayActive]);

  useEffect(() => {
    if (!replayPlaying || !replayActive || c.replay?.atEnd) return undefined;
    const timer = window.setInterval(() => {
      c.tickChartReplay(replaySpeed);
    }, liveTickTimingForSpeed(replaySpeed).tickMs);
    return () => window.clearInterval(timer);
  }, [replayPlaying, replayActive, c.replay?.atEnd, replaySpeed, c.tickChartReplay]);

  useEffect(() => {
    if (c.replay?.atEnd) setReplayPlaying(false);
  }, [c.replay?.atEnd]);

  const { armReplayFollow } = c;
  const toggleReplayPlay = useCallback(() => {
    if (!replayPlaying) armReplayFollow?.();
    setReplayPlaying(!replayPlaying);
  }, [replayPlaying, armReplayFollow]);

  const escapeLayersRef = useRef({});
  useEffect(() => {
    escapeLayersRef.current = {
      drawing: Boolean(c.activeTool),
      menu: Boolean(openGroup),
      picker: Boolean(pickTarget),
      note: noteOpen,
      dialog: confirmClearDrawings || unlockModal.open || Boolean(pendingModify),
      fullscreen: full,
    };
  }, [c.activeTool, openGroup, pickTarget, noteOpen, confirmClearDrawings, unlockModal.open, pendingModify, full]);

  useEffect(() => {
    if (replayModalTs != null || (!replayActive && !replaySelecting)) return undefined;
    let exitOnEscape = false;
    // Capture phase: look before menus and drawings handle the same key press and close.
    const onKeyCapture = (e) => {
      if (e.key !== 'Escape') return;
      const layers = escapeLayersRef.current;
      exitOnEscape = shouldExitReplayOnEscape({
        ...layers,
        menu: layers.menu || Boolean(document.querySelector(ESCAPE_LAYER_SELECTOR))
          || Boolean(e.target?.closest?.('#co-sidechat')),
        repeat: e.repeat,
      });
    };
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.key === 'Escape') {
        if (escapeLayersRef.current.note) setNoteOpen(false);
        if (!exitOnEscape || e.defaultPrevented) return;
        e.preventDefault();
        setReplayPlaying(false);
        if (replaySelecting) c.cancelReplaySelect();
        else c.exitChartReplay();
        return;
      }
      if (!replayActive) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        toggleReplayPlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setReplayPlaying(false);
        void c.stepChartReplay(e.shiftKey ? 5 : 1);
      }
    };
    window.addEventListener('keydown', onKeyCapture, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKeyCapture, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [replayModalTs, replayActive, replaySelecting, toggleReplayPlay, c.cancelReplaySelect, c.exitChartReplay, c.stepChartReplay]);

  const handleReplayButton = useCallback(() => {
    setPickTarget(null);
    setPickHover(null);
    c.cancelDrawing();
    if (c.replay?.phase === 'live') {
      const list = c.getChart()?.getDataList?.() || [];
      if (!list.length) return;
      // Default to a day before the latest candle so there is something to play.
      const latest = list[list.length - 1].timestamp;
      setReplayModalTs(Math.max(list[0].timestamp, latest - 24 * 60 * 60 * 1000));
      return;
    }
    setReplayPlaying(false);
    c.exitChartReplay();
  }, [c]);

  const handleReplaySelectMove = useCallback((e) => {
    const origin = replaySelectDragRef.current;
    if (origin && (Math.abs(e.clientX - origin.x) > 4 || Math.abs(e.clientY - origin.y) > 4)) {
      origin.dragged = true;
    }
    const pt = c.pixelToReplayBar(e.clientX, e.clientY);
    setReplayHover(pt);
  }, [c]);

  const handleReplaySelectDown = useCallback((e) => {
    const onChart = e.button === 0 && containerRef.current?.contains(e.target);
    replaySelectDragRef.current = onChart ? { x: e.clientX, y: e.clientY, dragged: false } : null;
  }, []);

  const handleReplaySelectUp = useCallback((e) => {
    const origin = replaySelectDragRef.current;
    replaySelectDragRef.current = null;
    if (!origin || origin.dragged || Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 6) return;
    const pt = c.pixelToReplayBar(e.clientX, e.clientY);
    if (!pt) return;
    setReplayPlaying(false);
    setReplayHover(null);
    c.startReplayAtIndex(pt.dataIndex);
  }, [c]);

  // Open inline drawing note editor on double-click / new text drawing; close on deselect
  useEffect(() => {
    if (!c.selected) {
      setNoteOpen(false);
      return;
    }
    if (c.selected.editTick > 0) {
      setNoteOpen(true);
    } else {
      setNoteOpen(false);
    }
  }, [c.selected?.id, c.selected?.editTick]);

  useEffect(() => {
    if (!noteOpen) return undefined;
    const raf = window.requestAnimationFrame(() => {
      const el = noteInputRef.current;
      if (!el) return;
      el.focus();
      el.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [noteOpen, c.selected?.id, c.selected?.editTick]);

  // Keep drawing tools and SL/TP chart pick mode mutually exclusive
  useEffect(() => {
    if (c.activeTool) {
      setPickTarget(null);
      setPickHover(null);
    }
  }, [c.activeTool]);

  useEffect(() => {
    if (!pickTarget) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setPickTarget(null);
        setPickHover(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickTarget]);

  function openAccountModal(mode = 'unlock', accountId = '') {
    void term.refreshHealth();
    setUnlockModal({ open: true, mode, accountId });
  }

  const digits = Number(term.spec?.digits ?? term.quote?.digits ?? sym.decimals ?? 2);
  const liveBid = Number(term.quote?.bid) || 0;
  const liveAsk = Number(term.quote?.ask) || 0;
  const liveEntry = ticketDraft.side === 'buy' ? liveAsk : liveBid;
  const effectiveDraftEntry = ticketDraft.orderKind === 'market' ? liveEntry : (Number(ticketDraft.entryInput) || 0);
  const draftSlNum = Number(ticketDraft.slInput) || 0;
  const draftTpNum = Number(ticketDraft.tpInput) || 0;

  const draftSizing = useMemo(() => calcRiskPosition({
    equity: term.account?.equity ?? 0,
    riskMode: 'lots',
    fixedLots: Number(ticketDraft.fixedLots),
    side: ticketDraft.side,
    entryPrice: effectiveDraftEntry,
    slPrice: draftSlNum,
    tpPrice: draftTpNum,
    spec: term.spec,
  }), [
    term.account?.equity,
    ticketDraft.fixedLots,
    ticketDraft.side,
    effectiveDraftEntry,
    draftSlNum,
    draftTpNum,
    term.spec,
  ]);

  const draftValuePerUnit = useMemo(() => {
    const lots = Number(draftSizing.lots);
    const point = Number(term.spec?.point) > 0 ? Number(term.spec.point) : 0;
    const tickSize = Number(term.spec?.tick_size) > 0 ? Number(term.spec.tick_size) : point;
    const tickValue = Number(term.spec?.tick_value) > 0 ? Number(term.spec.tick_value) : 0;
    if (lots > 0 && tickSize > 0 && tickValue > 0) return (tickValue / tickSize) * lots;
    return 0;
  }, [draftSizing.lots, term.spec]);

  const acctCurrency = term.account?.currency || 'USD';
  const currencyPrefix = acctCurrency === 'USD' ? '$' : `${acctCurrency} `;

  const handleTogglePick = useCallback((kind) => {
    if (chartTradingBlocked()) return;
    setPickHover(null);
    setPickTarget((cur) => {
      if (cur?.kind === kind) return null;
      c.cancelDrawing();
      if (kind === 'draft_sl') return { kind, label: 'Stop Loss', color: '#e5484d' };
      if (kind === 'draft_tp') return { kind, label: 'Take Profit', color: '#22a06b' };
      if (kind === 'draft_entry') return { kind, label: 'Trigger Price', color: '#d97706' };
      return null;
    });
  }, [c, chartTradingBlocked]);

  const handleDropChartBracket = useCallback(() => {
    if (chartTradingBlocked() || effectiveDraftEntry <= 0) return;
    const { topPrice, bottomPrice, span } = c.getVisiblePriceRange();
    const res = defaultBracketPrices({
      side: ticketDraft.side,
      entryPrice: effectiveDraftEntry,
      spec: term.spec,
      fallbackDigits: digits,
      visibleSpan: span,
      topPrice,
      bottomPrice,
    });
    if (!res) return;
    setPickTarget(null);
    setPickHover(null);
    patchDraft({ slInput: res.slText, tpInput: res.tpText });
  }, [c, effectiveDraftEntry, ticketDraft.side, term.spec, digits, patchDraft, chartTradingBlocked]);

  const handleClearBracket = useCallback(() => {
    if (chartTradingBlocked()) return;
    setPickTarget((cur) => (cur?.kind === 'draft_sl' || cur?.kind === 'draft_tp' ? null : cur));
    patchDraft({ slInput: '', tpInput: '' });
  }, [patchDraft, chartTradingBlocked]);

  const requestPositionStopUpdate = useCallback(({ pos, field, nextPrice, lineId }) => {
    if (!pos || chartTradingBlocked()) return;
    const isSl = field === 'sl';
    const prevPrice = isSl ? Number(pos.sl || 0) : Number(pos.tp || 0);
    const nextSl = isSl ? nextPrice : (Number(pos.sl || 0) > 0 ? Number(pos.sl) : 0);
    const nextTp = !isSl ? nextPrice : (Number(pos.tp || 0) > 0 ? Number(pos.tp) : 0);
    const valuePerUnit = inferPositionValuePerUnit(pos, term.spec);
    const estPnl = nextPrice > 0
      ? estimateLevelPnl({ side: pos.side, entryPrice: pos.price_open, targetPrice: nextPrice, lots: pos.volume, spec: term.spec, valuePerUnit })
      : null;

    if (confirmEnabled) {
      setPendingModify({ pos, field, nextPrice, prevPrice, lineId, estPnl, nextSl, nextTp });
      return;
    }

    void term.modifyPosition(pos.ticket, { sl: nextSl, tp: nextTp }).catch(() => {
      if (lineId && prevPrice > 0) c.resetTerminalLinePrice(lineId, prevPrice);
    });
  }, [confirmEnabled, term, c, chartTradingBlocked]);

  // Sync live MT5 open positions, pending orders, and pre-trade draft lines onto KLineChart
  const positionLines = useMemo(() => {
    if (!term.connected || replayEngaged) return [];
    const lines = [];

    for (const pos of term.positions) {
      if (!symbolMatchesChart(pos.symbol, symbolId)) continue;
      const pendingForPos = pendingModify?.pos?.ticket === pos.ticket ? pendingModify : null;
      const effectiveSl = pendingForPos ? pendingForPos.nextSl : Number(pos.sl || 0);
      const effectiveTp = pendingForPos ? pendingForPos.nextTp : Number(pos.tp || 0);
      const valuePerUnit = inferPositionValuePerUnit(pos, term.spec);
      const pnl = Number(pos.profit || 0);
      const pnlStr = `${pnl >= 0 ? '+' : '-'}${currencyPrefix}${Math.abs(pnl).toFixed(2)}`;

      lines.push({
        id: `pos_${pos.ticket}_entry`,
        price: pos.price_open,
        color: pos.side === 'buy' ? '#1f8a4c' : '#c2412d',
        dashed: false,
        draggable: false,
        zLevel: 8,
        label: `${pos.side.toUpperCase()} ${Number(pos.volume).toFixed(2)} · ${pnlStr}`,
        meta: {
          kind: 'pos_entry',
          ticket: pos.ticket,
          side: pos.side,
          hasSl: effectiveSl > 0,
          hasTp: effectiveTp > 0,
          digits,
          currencyPrefix,
        },
      });
      if (effectiveSl > 0) {
        lines.push({
          id: `pos_${pos.ticket}_sl`,
          price: effectiveSl,
          color: '#e5484d',
          dashed: true,
          draggable: true,
          clearable: true,
          zLevel: 12,
          meta: {
            kind: 'pos_sl',
            ticket: pos.ticket,
            side: pos.side,
            entryPrice: pos.price_open,
            currentPrice: pos.price_current,
            lots: pos.volume,
            valuePerUnit,
            digits,
            currencyPrefix,
          },
        });
      }
      if (effectiveTp > 0) {
        lines.push({
          id: `pos_${pos.ticket}_tp`,
          price: effectiveTp,
          color: '#22a06b',
          dashed: true,
          draggable: true,
          clearable: true,
          zLevel: 12,
          meta: {
            kind: 'pos_tp',
            ticket: pos.ticket,
            side: pos.side,
            entryPrice: pos.price_open,
            currentPrice: pos.price_current,
            lots: pos.volume,
            valuePerUnit,
            digits,
            currencyPrefix,
          },
        });
      }
    }

    for (const ord of term.orders) {
      if (!symbolMatchesChart(ord.symbol, symbolId)) continue;
      lines.push({
        id: `ord_${ord.ticket}_entry`,
        price: ord.price_open,
        color: '#d97706',
        dashed: true,
        draggable: false,
        zLevel: 7,
        label: `${String(ord.order_type || '').replace('_', ' ').toUpperCase()} ${Number(ord.volume).toFixed(2)}`,
        meta: { kind: 'ord_entry', digits, currencyPrefix },
      });
    }

    // Pre-trade Order Ticket draft lines (draggable & 2-way synced with ticket inputs)
    if (ticketOpen || pickTarget?.kind?.startsWith('draft_')) {
      const draftEntryNum = Number(ticketDraft.entryInput) || 0;
      if (ticketDraft.orderKind !== 'market' && draftEntryNum > 0) {
        lines.push({
          id: 'draft_entry',
          price: draftEntryNum,
          color: '#d97706',
          dashed: true,
          draggable: true,
          clearable: false,
          zLevel: 11,
          meta: {
            kind: 'draft_entry',
            prefix: `${ticketDraft.side.toUpperCase()} ${ticketDraft.orderKind.toUpperCase()}`,
            side: ticketDraft.side,
            digits,
            currencyPrefix,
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
          zLevel: 13,
          meta: {
            kind: 'draft_sl',
            side: ticketDraft.side,
            entryPrice: effectiveDraftEntry,
            lots: draftSizing.lots,
            valuePerUnit: draftValuePerUnit,
            digits,
            currencyPrefix,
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
          zLevel: 14,
          meta: {
            kind: 'draft_tp',
            side: ticketDraft.side,
            entryPrice: effectiveDraftEntry,
            lots: draftSizing.lots,
            valuePerUnit: draftValuePerUnit,
            slPrice: draftSlNum,
            digits,
            currencyPrefix,
          },
        });
      }
    }

    return lines;
  }, [
    replayEngaged,
    term.connected,
    term.positions,
    term.orders,
    term.spec,
    symbolId,
    pendingModify,
    currencyPrefix,
    digits,
    ticketOpen,
    pickTarget,
    ticketDraft.orderKind,
    ticketDraft.entryInput,
    ticketDraft.side,
    draftSlNum,
    draftTpNum,
    effectiveDraftEntry,
    draftSizing.lots,
    draftValuePerUnit,
  ]);

  const evaluatePickHit = useCallback((target, hit) => {
    if (!target || !hit) return null;
    const snapped = snapPriceToSpec(hit.price, term.spec, digits);
    if (!snapped.value) return null;

    let estPnl = null;
    let invalidMsg = '';

    if (target.kind === 'draft_sl' || target.kind === 'draft_tp') {
      const isSl = target.kind === 'draft_sl';
      if (effectiveDraftEntry > 0) {
        const badSide = isSl
          ? (ticketDraft.side === 'buy' ? snapped.value >= effectiveDraftEntry : snapped.value <= effectiveDraftEntry)
          : (ticketDraft.side === 'buy' ? snapped.value <= effectiveDraftEntry : snapped.value >= effectiveDraftEntry);
        if (badSide) {
          invalidMsg = isSl
            ? (ticketDraft.side === 'buy' ? 'SL must be below entry' : 'SL must be above entry')
            : (ticketDraft.side === 'buy' ? 'TP must be above entry' : 'TP must be below entry');
        }
        const previewSizing = calcRiskPosition({
          equity: term.account?.equity ?? 0,
          riskMode: 'lots',
          fixedLots: Number(ticketDraft.fixedLots),
          side: ticketDraft.side,
          entryPrice: effectiveDraftEntry,
          slPrice: isSl ? snapped.value : draftSlNum,
          tpPrice: !isSl ? snapped.value : draftTpNum,
          spec: term.spec,
        });
        estPnl = isSl
          ? (previewSizing.riskUsd != null ? -previewSizing.riskUsd : null)
          : (previewSizing.rewardUsd != null ? previewSizing.rewardUsd : null);
      }
    } else if (target.kind === 'pos_add_sl' || target.kind === 'pos_add_tp') {
      const isSl = target.kind === 'pos_add_sl';
      const check = validateLiveStopLevel({
        side: target.side,
        kind: isSl ? 'sl' : 'tp',
        targetPrice: snapped.value,
        currentPrice: target.price_current,
        digits,
      });
      if (!check.ok) invalidMsg = check.error;
      estPnl = estimateLevelPnl({
        side: target.side,
        entryPrice: target.price_open,
        targetPrice: snapped.value,
        lots: target.volume,
        spec: term.spec,
        valuePerUnit: target.valuePerUnit,
      });
    }

    return {
      y: hit.y,
      paneWidth: hit.paneMain?.width || 0,
      price: snapped.value,
      text: snapped.text,
      estPnl,
      invalidMsg,
    };
  }, [
    term.spec,
    term.account?.equity,
    digits,
    effectiveDraftEntry,
    ticketDraft.side,
    ticketDraft.fixedLots,
    draftSlNum,
    draftTpNum,
  ]);

  const terminalLineCallbacks = useMemo(() => guardHandlers({
    onDragMove: (meta, rawPrice) => {
      if (!meta || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) <= 0) return;
      if (meta.kind === 'draft_sl' || meta.kind === 'draft_tp' || meta.kind === 'draft_entry') {
        const snapped = snapPriceToSpec(rawPrice, term.spec, digits);
        if (!snapped.text) return;
        if (meta.kind === 'draft_sl') patchDraft({ slInput: snapped.text });
        else if (meta.kind === 'draft_tp') patchDraft({ tpInput: snapped.text });
        else patchDraft({ entryInput: snapped.text });
      }
    },
    onDragEnd: (meta, rawPrice) => {
      if (!meta) return;
      const snapped = snapPriceToSpec(rawPrice, term.spec, digits);
      if (meta.kind === 'draft_sl' || meta.kind === 'draft_tp' || meta.kind === 'draft_entry') {
        if (snapped.value > 0) {
          if (meta.kind === 'draft_sl') patchDraft({ slInput: snapped.text });
          else if (meta.kind === 'draft_tp') patchDraft({ tpInput: snapped.text });
          else patchDraft({ entryInput: snapped.text });
          c.resetTerminalLinePrice(meta.lineId, snapped.value);
        }
        return;
      }
      if (meta.kind === 'pos_sl' || meta.kind === 'pos_tp') {
        const isSl = meta.kind === 'pos_sl';
        const pos = term.positions.find((p) => p.ticket === meta.ticket);
        if (!pos) return;
        const prevVal = isSl ? Number(pos.sl || 0) : Number(pos.tp || 0);
        if (!snapped.value || Math.abs(snapped.value - prevVal) < snapped.step * 0.5) {
          if (prevVal > 0) c.resetTerminalLinePrice(meta.lineId, prevVal);
          return;
        }
        const check = validateLiveStopLevel({
          side: pos.side,
          kind: isSl ? 'sl' : 'tp',
          targetPrice: snapped.value,
          currentPrice: pos.price_current,
          digits,
        });
        if (!check.ok) {
          toast.warning(check.error);
          if (prevVal > 0) c.resetTerminalLinePrice(meta.lineId, prevVal);
          return;
        }
        c.resetTerminalLinePrice(meta.lineId, snapped.value);
        requestPositionStopUpdate({ pos, field: isSl ? 'sl' : 'tp', nextPrice: snapped.value, lineId: meta.lineId });
      }
    },
    onEntryHandleStart: (actionKey, meta, { x, y }) => {
      if (!meta || meta.kind !== 'pos_entry') return;
      const pos = term.positions.find((p) => p.ticket === meta.ticket);
      if (!pos) return;
      const isSl = actionKey === 'add_sl';
      c.cancelDrawing();
      const target = {
        kind: isSl ? 'pos_add_sl' : 'pos_add_tp',
        ticket: pos.ticket,
        symbol: pos.symbol,
        side: pos.side,
        volume: pos.volume,
        price_open: pos.price_open,
        price_current: pos.price_current,
        sl: pos.sl,
        tp: pos.tp,
        valuePerUnit: inferPositionValuePerUnit(pos, term.spec),
        label: isSl ? 'Stop Loss' : 'Take Profit',
        color: isSl ? '#e5484d' : '#22a06b',
        dragging: true,
      };
      entryDragRef.current = { target, startY: y, moved: false };
      setPickTarget(target);
      const hit = c.localToCandlePrice(x, y, { clampY: true });
      setPickHover(evaluatePickHit(target, hit));
    },
    onEntryHandleMove: (_actionKey, _meta, { x, y }) => {
      const drag = entryDragRef.current;
      if (!drag) return;
      if (Math.abs(y - drag.startY) >= 6) drag.moved = true;
      const hit = c.localToCandlePrice(x, y, { clampY: true });
      setPickHover(evaluatePickHit(drag.target, hit));
    },
    onEntryHandleEnd: (_actionKey, _meta, { x, y }) => {
      const drag = entryDragRef.current;
      entryDragRef.current = null;
      if (!drag) return;
      const moved = drag.moved || Math.abs(y - drag.startY) >= 6;
      if (!moved) {
        // User clicked without dragging: stay in crosshair click-to-place mode
        setPickTarget({ ...drag.target, dragging: false });
        return;
      }
      const hit = c.localToCandlePrice(x, y, { clampY: true });
      const info = evaluatePickHit(drag.target, hit);
      setPickTarget(null);
      setPickHover(null);
      if (!info) return;
      if (info.invalidMsg) {
        toast.warning(info.invalidMsg);
        return;
      }
      const pos = term.positions.find((p) => p.ticket === drag.target.ticket);
      if (!pos) return;
      const isSl = drag.target.kind === 'pos_add_sl';
      requestPositionStopUpdate({
        pos,
        field: isSl ? 'sl' : 'tp',
        nextPrice: info.price,
        lineId: `pos_${pos.ticket}_${isSl ? 'sl' : 'tp'}`,
      });
    },
    onAction: (actionKey, meta) => {
      if (!meta) return;
      if (actionKey === 'clear') {
        if (meta.kind === 'draft_sl') {
          patchDraft({ slInput: '' });
          return;
        }
        if (meta.kind === 'draft_tp') {
          patchDraft({ tpInput: '' });
          return;
        }
        if (meta.kind === 'pos_sl' || meta.kind === 'pos_tp') {
          const pos = term.positions.find((p) => p.ticket === meta.ticket);
          if (!pos) return;
          requestPositionStopUpdate({
            pos,
            field: meta.kind === 'pos_sl' ? 'sl' : 'tp',
            nextPrice: 0,
            lineId: meta.lineId,
          });
        }
      }
    },
  }, chartTradingBlocked), [term.spec, term.positions, digits, patchDraft, c, requestPositionStopUpdate, evaluatePickHit, chartTradingBlocked]);

  useEffect(() => {
    if (!c.ready) return;
    c.syncPositionLines(positionLines, terminalLineCallbacks);
  }, [c.ready, c.syncPositionLines, positionLines, terminalLineCallbacks, symbolId]);

  // Sync live market Bid & Ask lines (prefers connected MT5 broker quote, falls back to chart relay / Binance bookTicker)
  const activeBidAsk = useMemo(() => {
    if (!showBidAsk || replayEngaged) return null;
    if (term.connected) {
      const b = Number(term.quote?.bid);
      const a = Number(term.quote?.ask);
      const qSym = term.quote?.symbol || term.quote?.broker_symbol;
      if (b > 0 && a > 0 && (!qSym || symbolMatchesChart(qSym, symbolId))) {
        return { bid: b, ask: a };
      }
    }
    if (c.relayQuote && c.relayQuote.symbol === symbolId && c.relayQuote.bid > 0 && c.relayQuote.ask > 0) {
      return { bid: c.relayQuote.bid, ask: c.relayQuote.ask };
    }
    return null;
  }, [showBidAsk, replayEngaged, term.connected, term.quote, c.relayQuote, symbolId]);

  useEffect(() => {
    if (!c.ready) return;
    if (activeBidAsk) {
      c.syncMarketBidAsk({ bid: activeBidAsk.bid, ask: activeBidAsk.ask, digits });
    } else {
      c.syncMarketBidAsk();
    }
  }, [c.ready, c.syncMarketBidAsk, activeBidAsk, digits, symbolId]);

  function evaluatePickPoint(clientX, clientY) {
    if (!pickTarget || chartTradingBlocked()) return null;
    const hit = c.pixelToCandlePrice(clientX, clientY);
    return evaluatePickHit(pickTarget, hit);
  }

  function handlePickPointerMove(e) {
    const info = evaluatePickPoint(e.clientX, e.clientY);
    setPickHover(info);
  }

  function handlePickClick(e) {
    if (!pickTarget || chartTradingBlocked()) return;
    const info = evaluatePickPoint(e.clientX, e.clientY);
    if (!info) return;

    if (pickTarget.kind === 'draft_sl') {
      patchDraft({ slInput: info.text });
      setPickTarget(null);
      setPickHover(null);
      return;
    }
    if (pickTarget.kind === 'draft_tp') {
      patchDraft({ tpInput: info.text });
      setPickTarget(null);
      setPickHover(null);
      return;
    }
    if (pickTarget.kind === 'draft_entry') {
      patchDraft({ entryInput: info.text });
      setPickTarget(null);
      setPickHover(null);
      return;
    }
    if (pickTarget.kind === 'pos_add_sl' || pickTarget.kind === 'pos_add_tp') {
      if (info.invalidMsg) {
        toast.warning(info.invalidMsg);
        return;
      }
      const pos = term.positions.find((p) => p.ticket === pickTarget.ticket);
      const isSl = pickTarget.kind === 'pos_add_sl';
      setPickTarget(null);
      setPickHover(null);
      if (!pos) return;
      requestPositionStopUpdate({
        pos,
        field: isSl ? 'sl' : 'tp',
        nextPrice: info.price,
        lineId: `pos_${pos.ticket}_${isSl ? 'sl' : 'tp'}`,
      });
    }
  }

  // When unlocked on MT5 Trade Terminal, feed live broker Bid into the chart as a fallback
  // if the chart relay is offline or for symbols without a live relay stream.
  useEffect(() => {
    if (!c.ready || !term.connected || c.feedStatus === 'live') return;
    const bid = Number(term.quote?.bid);
    const qSym = term.quote?.symbol || term.quote?.broker_symbol;
    if (bid > 0 && qSym && symbolMatchesChart(qSym, symbolId)) {
      c.pushLiveTick(symbolId, bid, Date.now());
    }
  }, [c.ready, c.feedStatus, c.pushLiveTick, term.connected, term.quote, symbolId]);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('symbol', symbolId);
    url.searchParams.set('tf', tfId);
    window.history.replaceState(null, '', url);
  }, [symbolId, tfId]);

  useEffect(() => {
    if (!openGroup) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.draw-fly, .kc__tools')) setOpenGroup(null);
    };
    const onKey = (e) => e.key === 'Escape' && setOpenGroup(null);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openGroup]);

  useEffect(() => {
    if (!full) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && setFull(false);
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [full]);

  const activeTermAccount = useMemo(
    () => term.terminalAccounts.find((a) => a.id === term.session?.terminalAccountId) || null,
    [term.terminalAccounts, term.session?.terminalAccountId],
  );
  const activeBrokerLogo = useMemo(
    () => resolveBrokerLogo(
      activeTermAccount?.broker || term.account?.company || '',
      term.session?.server || term.account?.server || activeTermAccount?.server || '',
    ),
    [activeTermAccount, term.account, term.session],
  );
  const firstSavedLogo = useMemo(
    () => (term.terminalAccounts[0]
      ? resolveBrokerLogo(term.terminalAccounts[0].broker, term.terminalAccounts[0].server)
      : ''),
    [term.terminalAccounts],
  );

  const floatingProfit = Number(term.account?.profit || 0);
  const todayPnl = useMemo(() => {
    const today = todayString();
    const row = (appData?.journalDaily || []).find((entry) => entry?.date === today);
    return rowPnl(row) + floatingProfit;
  }, [appData?.journalDaily, floatingProfit]);
  const liveBalance = Number(term.account?.balance);
  const liveEquity = Number(term.account?.equity);
  const liveFreeMargin = Number(term.account?.margin_free);
  const liveMarginLevel = Number(term.account?.margin_level);
  const activeTradeMode = String(term.account?.trade_mode || term.session?.tradeMode || '').toLowerCase();
  const fmtTopMoney = (val) => (
    Number.isFinite(val)
      ? `${currencyPrefix}${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : '—'
  );

  const accountMetricsStrip = term.connected ? (
    <div className="kc-top-metrics" aria-label="MT5 account metrics">
      <span className="kc-top-metric">
        <em>Bal</em>
        <strong>{fmtTopMoney(liveBalance)}</strong>
      </span>
      <span className="kc-top-metric__sep" aria-hidden="true" />
      <span className="kc-top-metric">
        <em>Eq</em>
        <strong>{fmtTopMoney(liveEquity)}</strong>
      </span>
      <span className="kc-top-metric__sep kc-top-metric--lg" aria-hidden="true" />
      <span className="kc-top-metric kc-top-metric--lg">
        <em>Free</em>
        <strong>{fmtTopMoney(liveFreeMargin)}</strong>
      </span>
      {liveMarginLevel > 0 ? (
        <>
          <span className="kc-top-metric__sep kc-top-metric--xl" aria-hidden="true" />
          <span className="kc-top-metric kc-top-metric--xl">
            <em>Margin</em>
            <strong>{liveMarginLevel.toFixed(0)}%</strong>
          </span>
        </>
      ) : null}
    </div>
  ) : null;

  const accountDropdown = (
    <Menu
      label="MT5 Trade Account"
      align="end"
      className="kc__acctmenu"
      trigger={
        term.connected ? (
          <span className="kc__termpill kc__termpill--live">
            <span className="kc-broker-ava kc-broker-ava--sm">
              <img src={activeBrokerLogo} alt="" />
            </span>
            <span className="kc__termpill-name">{term.session?.accountName || `MT5 ${term.account?.login || ''}`}</span>
            {activeTradeMode && activeTradeMode !== 'unknown' ? (
              <span className={`kc-mode-pill kc-mode-pill--xs ${activeTradeMode === 'demo' ? 'kc-mode-pill--demo' : 'kc-mode-pill--live'}`}>
                {activeTradeMode.toUpperCase()}
              </span>
            ) : null}
            <span className="kc__termpill-sep" aria-hidden="true" />
            <strong className={`kc__termpill-pnl ${floatingProfit > 0 ? 'is-good' : floatingProfit < 0 ? 'is-bad' : ''}`}>
              {floatingProfit >= 0 ? '+' : '-'}{currencyPrefix}{Math.abs(floatingProfit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
            <LuChevronDown className="kc__termpill-chev" aria-hidden="true" />
          </span>
        ) : (
          <span className="kc__termpill">
            {firstSavedLogo ? (
              <span className="kc-broker-ava kc-broker-ava--sm">
                <img src={firstSavedLogo} alt="" />
              </span>
            ) : (
              <LuActivity aria-hidden="true" />
            )}
            <span>Trade MT5</span>
            {term.terminalAccounts.length ? (
              <span className="kc__termpill-count">{term.terminalAccounts.length}</span>
            ) : null}
            <LuChevronDown className="kc__termpill-chev" aria-hidden="true" />
          </span>
        )
      }
    >
      <div className="kc-acct-head">
        <span>MT5 Trade Accounts</span>
        {term.connected ? (
          <span className="kc-acct-head__badge">Connected</span>
        ) : term.poolHealth?.ok ? (
          <span className="kc-acct-head__meta">{term.poolHealth.available_slots}/{term.poolHealth.max_slots} slots</span>
        ) : null}
      </div>
      <div className="kc-acct-list">
        {term.terminalAccounts.length ? (
          term.terminalAccounts.map((acc) => {
            const isCurrent = term.connected && term.session?.terminalAccountId === acc.id;
            const unlockedEntry = term.unlockedSessions?.[acc.id] || null;
            const isUnlocked = Boolean(unlockedEntry?.token);
            const logo = resolveBrokerLogo(acc.broker, acc.server);
            const badgeMode = isCurrent && term.account?.trade_mode && term.account.trade_mode !== 'unknown'
              ? String(term.account.trade_mode).toLowerCase()
              : String(acc.account_type || 'live').toLowerCase();
            return (
              <button
                key={acc.id}
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                className={`v2-menu__item kc-acct-card${isCurrent ? ' is-current' : ''}`}
                onClick={() => {
                  if (isCurrent) {
                    setTicketOpen(true);
                  } else if (isUnlocked) {
                    term.switchAccount(acc.id);
                    setTicketOpen(true);
                  } else {
                    openAccountModal('unlock', acc.id);
                  }
                }}
              >
                <span className="kc-broker-ava">
                  <img src={logo} alt="" />
                </span>
                <span className="kc-acct-item">
                  <span className="kc-acct-item__top">
                    <strong>{acc.label}</strong>
                    <span className={`kc-mode-pill ${badgeMode === 'demo' ? 'kc-mode-pill--demo' : 'kc-mode-pill--live'}`}>
                      {badgeMode.toUpperCase()}
                    </span>
                    {isCurrent ? (
                      <span className="kc-acct-status kc-acct-status--live">Active</span>
                    ) : isUnlocked ? (
                      <span className="kc-acct-status kc-acct-status--live">Live</span>
                    ) : (
                      <span className="kc-acct-status kc-acct-status--off">Disconnected</span>
                    )}
                  </span>
                  <span className="kc-acct-item__sub">
                    {acc.login} · {acc.server}
                  </span>
                </span>
                <span className="kc-acct-right">
                  {isCurrent ? (
                    <>
                      {Number.isFinite(liveEquity) ? (
                        <span className="kc-acct-right__eq">
                          {currencyPrefix}{liveEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      ) : null}
                      <span className="kc-acct-check" aria-label="Connected">
                        <LuCheck aria-hidden="true" />
                      </span>
                    </>
                  ) : isUnlocked ? (
                    <span className="kc-acct-right__cta">Switch</span>
                  ) : (
                    <span className="kc-acct-right__cta">{acc.has_saved_credentials ? 'Reconnect' : 'Connect'}</span>
                  )}
                </span>
              </button>
            );
          })
        ) : (
          <div className="kc-acct-empty">No MT5 trade accounts saved yet</div>
        )}
      </div>
      <MenuSeparator />
      <div className="kc-acct-actions">
        <button type="button" role="menuitem" className="v2-menu__item kc-acct-act" onClick={() => openAccountModal('add')}>
          <span className="kc-acct-add">
            <LuPlus aria-hidden="true" /> Add MT5 Account
          </span>
        </button>
        <button type="button" role="menuitem" className="v2-menu__item kc-acct-act" onClick={() => navigate(`${V2_DASHBOARD}/chart/accounts`)}>
          <span className="kc-acct-manage">
            <LuWallet aria-hidden="true" /> Manage Trade Accounts
          </span>
        </button>
      </div>
    </Menu>
  );

  const topTerminalContent = analyzeOnly ? null : (
    <>
      {accountMetricsStrip}
      {accountDropdown}
    </>
  );

  return (
    <div className={`kc${full ? ' kc--full' : ''}`}>
      {!analyzeOnly && !full && topSlot ? createPortal(topTerminalContent, topSlot) : null}
      <div className="kc__top">
        <Menu
          label="Symbol"
          align="start"
          className="kc__symmenu"
          trigger={(
            <span className="kc__sym kc__drop">
              {sym.label}
              <LuChevronDown className="kc__drop-chev" aria-hidden="true" />
            </span>
          )}
        >
          {CHART_SYMBOLS.map((s) => (
            <MenuItem key={s.id} onClick={() => setSymbolId(s.id)}>
              <span className="kc__symitem">
                <strong>{s.label}</strong>
                <span className="kc__name">{s.name}</span>
                {s.id === symbolId ? <LuCheck className="kc-acct-item__check" aria-hidden="true" /> : null}
              </span>
            </MenuItem>
          ))}
        </Menu>
        <Menu
          label="Timeframe"
          align="start"
          className="kc__tfmenu"
          trigger={(
            <span className="kc__drop">
              {timeframe(tfId).label}
              <LuChevronDown className="kc__drop-chev" aria-hidden="true" />
            </span>
          )}
        >
          {TIMEFRAMES.map((t) => (
            <MenuItem key={t.id} onClick={() => setTfId(t.id)}>
              <span className="kc__tfitem">
                {t.label}
                {t.id === tfId ? <LuCheck className="kc-acct-item__check" aria-hidden="true" /> : null}
              </span>
            </MenuItem>
          ))}
        </Menu>
        <Seg label="Chart type" options={CHART_TYPES} value={c.chartType} onChange={c.setChartType} />
        <Menu
          label="Indicators"
          trigger={(
            <span className="kc__drop">
              Indicators{c.indicators.length ? ` (${c.indicators.length})` : ''}
              <LuChevronDown className="kc__drop-chev" aria-hidden="true" />
            </span>
          )}
        >
          {INDICATORS.map((n) => (
            <MenuCheckboxItem key={n} checked={c.indicators.includes(n)} onChange={() => c.toggleIndicator(n)}>{n}</MenuCheckboxItem>
          ))}
          <MenuSeparator />
          <MenuCheckboxItem checked={showBidAsk} onChange={setShowBidAsk}>Bid / Ask lines</MenuCheckboxItem>
          <MenuCheckboxItem checked={c.showVolume} onChange={c.toggleVolume}>Volume</MenuCheckboxItem>
        </Menu>
        <Menu
          label="Chart settings"
          className="kc__appear-menu"
          trigger={(
            <span className="kc__drop">
              <LuSettings aria-hidden="true" />
              Settings
              <LuChevronDown className="kc__drop-chev" aria-hidden="true" />
            </span>
          )}
        >
          <div className="kc__appear">
            <div className="kc__appear-label">Background</div>
            <div className="kc__appear-presets">
              {CHART_BG_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`kc__appear-preset${(c.appearance?.background || null) === preset.color ? ' is-active' : ''}`}
                  onClick={() => c.setChartAppearance({ background: preset.color })}
                >
                  <span className="kc__appear-swatch" style={{ background: preset.color || 'var(--solid)' }} />
                  {preset.label}
                </button>
              ))}
            </div>
            <label className="kc__appear-custom">
              Custom colour
              <input
                type="color"
                value={toColorInputValue(c.appearance?.background, isDark ? '#17181f' : '#f6f7fa')}
                onChange={(e) => c.setChartAppearance({ background: e.target.value })}
                aria-label="Custom chart background colour"
              />
            </label>
          </div>
          <MenuSeparator />
          <div className="kc__appear">
            <div className="kc__appear-label">Candles</div>
            <label className="kc__appear-custom">
              Up candle
              <input
                type="color"
                value={toColorInputValue(c.appearance?.candleUp, tokens.good)}
                onChange={(e) => c.setChartAppearance({ candleUp: e.target.value })}
                aria-label="Up candle colour"
              />
            </label>
            <label className="kc__appear-custom">
              Down candle
              <input
                type="color"
                value={toColorInputValue(c.appearance?.candleDown, tokens.bad)}
                onChange={(e) => c.setChartAppearance({ candleDown: e.target.value })}
                aria-label="Down candle colour"
              />
            </label>
            <button
              type="button"
              className="kc__appear-reset"
              onClick={() => c.setChartAppearance({ candleUp: null, candleDown: null })}
            >
              Reset candle colours
            </button>
          </div>
          <MenuSeparator />
          <MenuCheckboxItem checked={c.appearance?.showGrid !== false} onChange={(on) => c.setChartAppearance({ showGrid: on })}>
            Grid lines
          </MenuCheckboxItem>
        </Menu>
        <IconButton
          className="kc-replay-btn"
          label={c.replay?.phase === 'live' ? 'Replay' : 'Exit replay'}
          active={c.replay?.phase !== 'live'}
          onClick={handleReplayButton}
        >
          <LuHistory aria-hidden="true" />
          <span>Replay</span>
        </IconButton>
        <span className="kc__spacer" />
        {c.limitHit ? <span className="kc__err">Drawing limit reached ({c.maxDrawings} per account). Delete one to add more.</span> : null}
        {c.planNotice ? <span className="kc__err">{c.planNotice} <Link to={`${V2_BASE}/pricing`}>See plans</Link></span> : null}
        {c.loadError ? <span className="kc__err">{c.loadError}</span> : null}
        {!analyzeOnly && (full || !topSlot) ? topTerminalContent : null}
        {!analyzeOnly && term.connected ? (
          <IconButton
            label={ticketOpen ? 'Hide Order Ticket' : 'Show Order Ticket'}
            active={ticketOpen}
            onClick={() => setTicketOpen((v) => !v)}
          >
            {ticketOpen ? <LuPanelRightClose aria-hidden="true" /> : <LuPanelRightOpen aria-hidden="true" />}
          </IconButton>
        ) : null}
        <IconButton label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => setFull((v) => !v)}>
          {full ? <LuMinimize2 /> : <LuMaximize2 />}
        </IconButton>
      </div>
      <div className="kc__body" ref={bodyRef}>
        <div className="kc__tools" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
          <IconButton label="Cursor (cancel drawing)" active={!c.activeTool} onClick={c.cancelDrawing}><LuMousePointer2 /></IconButton>
          {DRAWING_TOOL_GROUPS.map((g) => (
            <IconButton
              key={g.id}
              label={g.label}
              active={openGroup === g.id || drawingToolsInGroup(g).some((tool) => tool.name === c.activeTool)}
              aria-haspopup="true"
              aria-expanded={openGroup === g.id}
              onClick={() => setOpenGroup((cur) => (cur === g.id ? null : g.id))}
            >
              <DrawingGroupIcon name={g.icon} />
            </IconButton>
          ))}
          <span className="kc__sep" />
          <IconButton label="Magnet mode" active={c.magnet} onClick={() => c.setMagnet(!c.magnet)}><LuMagnet /></IconButton>
          <IconButton label={c.locked ? 'Unlock drawings' : 'Lock drawings'} active={c.locked} onClick={() => c.setLocked(!c.locked)}>
            {c.locked ? <LuLock /> : <LuLockOpen />}
          </IconButton>
          <IconButton label={c.hidden ? 'Show drawings' : 'Hide drawings'} active={c.hidden} onClick={() => c.setHidden(!c.hidden)}>
            {c.hidden ? <LuEyeOff /> : <LuEye />}
          </IconButton>
          <IconButton label="Remove all drawings" onClick={() => setConfirmClearDrawings(true)}><LuTrash2 /></IconButton>
        </div>
        {openGroup ? (
          <DrawingToolFlyout
            className="draw-fly--chart"
            groupId={openGroup}
            activeTool={c.activeTool}
            onPick={(name) => {
              setOpenGroup(null);
              c.startDrawing(name);
            }}
          />
        ) : null}
        <div
          className={`kc__chartwrap${pickTarget && !replayEngaged ? ' is-picking' : ''}${replaySelecting ? ' is-replay-select' : ''}`}
          style={c.appearance?.background ? { background: c.appearance.background } : undefined}
          onPointerDown={replaySelecting ? handleReplaySelectDown : undefined}
          onPointerMove={replaySelecting ? handleReplaySelectMove : undefined}
          onPointerUp={replaySelecting ? handleReplaySelectUp : undefined}
          onPointerLeave={replaySelecting ? () => { replaySelectDragRef.current = null; setReplayHover(null); } : undefined}
        >
          <div ref={containerRef} className="kc__chart" data-testid="kline-chart" />
          {replayActive ? <span className="kc-replay-badge">Replay</span> : null}
          {replaySelecting ? (
            <div className="kc-replay-hint" role="status">
              <span>Click a candle to start replay from that bar.</span>
              <button type="button" className="kc-replay__select" onClick={c.cancelReplaySelect}>Cancel</button>
            </div>
          ) : null}
          {replaySelecting && replayHover ? (
            <div className="kc-replay-layer" aria-hidden="true">
              <div className="kc-replay-guide" style={{ left: `${replayHover.x}px` }}>
                <span className="kc-replay-guide__pill">{formatReplayClock(replayHover.bar?.timestamp)}</span>
              </div>
            </div>
          ) : null}
          <FootprintLayer
            active={effectiveChartType(c.chartType, c.replay?.phase) === 'footprint'}
            ready={c.ready}
            getChart={c.getChart}
            symbolId={symbolId}
            tfId={tfId}
            upColor={c.appearance?.candleUp || '#22c55e'}
            downColor={c.appearance?.candleDown || '#f87171'}
            textColor="#d4d4de"
          />
          {pickTarget && !replayEngaged ? (
            <>
              <div
                className={`kc-pick-layer${pickTarget.dragging ? ' kc-pick-layer--drag' : ''}`}
                onPointerMove={pickTarget.dragging ? undefined : handlePickPointerMove}
                onPointerLeave={pickTarget.dragging ? undefined : () => setPickHover(null)}
                onClick={pickTarget.dragging ? undefined : handlePickClick}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPickTarget(null);
                  setPickHover(null);
                }}
              >
                {pickHover ? (
                  <div
                    className="kc-pick-guide"
                    style={{
                      top: `${pickHover.y}px`,
                      width: pickHover.paneWidth ? `${pickHover.paneWidth}px` : '100%',
                      '--pick-color': pickHover.invalidMsg ? '#d97706' : pickTarget.color,
                    }}
                  >
                    <span className="kc-pick-guide__pill">
                      {pickTarget.label} · {pickHover.text}
                      {pickHover.invalidMsg
                        ? ` · ${pickHover.invalidMsg}`
                        : pickHover.estPnl != null
                          ? ` (${pickHover.estPnl >= 0 ? '+' : '-'}${currencyPrefix}${Math.abs(pickHover.estPnl).toFixed(2)})`
                          : ''}
                    </span>
                  </div>
                ) : null}
              </div>
              <div className="kc-pick-hud" role="status" aria-live="polite">
                <LuCrosshair className="kc-pick-hud__icon" style={{ color: pickTarget.color }} aria-hidden="true" />
                <span className="kc-pick-hud__text">
                  {pickTarget.dragging ? 'Release to set ' : 'Click chart to set '}
                  <strong>{pickTarget.label}</strong>
                  {pickTarget.ticket ? ` on ${String(pickTarget.side || '').toUpperCase()} ${Number(pickTarget.volume).toFixed(2)} ${pickTarget.symbol}` : ''}
                  {pickHover ? ` · ${pickHover.text}` : ''}
                </span>
                <button
                  type="button"
                  className="kc-pick-hud__cancel"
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
          {c.selected ? (
            <div className="kc__stylewrap">
              <div className="kc__style" role="group" aria-label="Selected drawing">
                <button
                  type="button"
                  className={`kc__notebtn${noteOpen || c.selected.note?.trim() ? ' is-active' : ''}`}
                  aria-expanded={noteOpen}
                  aria-label={c.selected.note?.trim() ? `Edit drawing note: ${c.selected.note.trim()}` : 'Add note to drawing'}
                  title="Add or edit note (or double-click drawing)"
                  onClick={() => setNoteOpen((v) => !v)}
                >
                  <LuStickyNote aria-hidden="true" />
                  <span>{c.selected.note?.trim() ? c.selected.note.trim() : 'Note'}</span>
                </button>
                <span className="kc__style-sep" aria-hidden="true" />
                {COLORS.map((col) => (
                  <button key={col} type="button" className="kc__swatch" style={{ background: col }} aria-label={`Colour ${col}`} onClick={() => c.styleSelected({ color: col })} />
                ))}
                <span className="kc__style-sep" aria-hidden="true" />
                {[1, 2, 3].map((n) => (
                  <button key={n} type="button" className="kc__w" aria-label={`Line width ${n}`} onClick={() => c.styleSelected({ size: n })}>{n}px</button>
                ))}
                <IconButton label="Delete drawing" onClick={c.removeSelected}><LuX /></IconButton>
              </div>
              {noteOpen ? (
                <div
                  className="kc__notepop"
                  role="group"
                  aria-label="Drawing note editor"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setNoteOpen(false);
                    }
                  }}
                >
                  <div className="kc__noterow">
                    <input
                      ref={noteInputRef}
                      type="text"
                      className="kc__noteinput"
                      value={c.selected.note || ''}
                      maxLength={80}
                      placeholder="Write note (e.g. POI, OB, FVG, BSL)..."
                      aria-label="Drawing note"
                      onChange={(e) => c.setSelectedNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          setNoteOpen(false);
                        }
                      }}
                    />
                    {c.selected.note ? (
                      <button
                        type="button"
                        className="kc__noteclear"
                        aria-label="Clear drawing note"
                        title="Clear note"
                        onClick={() => {
                          c.setSelectedNote('');
                          noteInputRef.current?.focus();
                        }}
                      >
                        <LuX aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="kc__notedone"
                      aria-label="Done editing note"
                      title="Done (Enter)"
                      onClick={() => setNoteOpen(false)}
                    >
                      <LuCheck aria-hidden="true" />
                    </button>
                  </div>
                  <div className="kc__notepresets" role="group" aria-label="Quick note presets">
                    {DRAWING_NOTE_PRESETS.map((preset) => {
                      const active = (c.selected.note || '').trim().toUpperCase() === preset.toUpperCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          className={`kc__notechip${active ? ' is-active' : ''}`}
                          onClick={() => {
                            c.setSelectedNote(active ? '' : preset);
                            noteInputRef.current?.focus();
                          }}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {!analyzeOnly && term.connected && ticketOpen && !replayActive && !replaySelecting ? (
          <OrderTicketPanel
            symbolId={symbolId}
            account={term.account}
            quote={term.quote}
            spec={term.spec}
            brief={term.brief}
            todayPnl={todayPnl}
            busy={term.busyAction === 'order'}
            confirmEnabled={confirmEnabled}
            onConfirmEnabledChange={setConfirmEnabled}
            draft={ticketDraft}
            onDraftChange={patchDraft}
            sizing={draftSizing}
            pickTarget={pickTarget}
            onTogglePick={handleTogglePick}
            onDropBracket={handleDropChartBracket}
            onClearBracket={handleClearBracket}
            onPlaceOrder={(...args) => (chartTradingBlocked() ? undefined : term.placeOrder(...args))}
            onClosePanel={() => setTicketOpen(false)}
            copyStatus={term.copyStatus}
            onOpenCopyTrader={() => navigate(`${V2_DASHBOARD}/chart/copy`)}
          />
        ) : null}
      </div>
      <ChartReplayBar
        replay={c.replay || { phase: 'live' }}
        playing={replayPlaying}
        speedId={replaySpeed}
        onPlayToggle={toggleReplayPlay}
        onStep={(n) => {
          setReplayPlaying(false);
          void c.stepChartReplay(n);
        }}
        onSpeed={setReplaySpeed}
        onChangeStart={() => {
          setReplayPlaying(false);
          setReplayModalTs(c.replay.cursorTs);
        }}
        onExit={() => {
          setReplayPlaying(false);
          c.exitChartReplay();
        }}
      />
      {replayModalTs != null ? (
        <ChartReplayModal
          initialTs={replayModalTs}
          active={replayActive}
          onStart={c.startReplayAtTime}
          onPickCandle={() => {
            setReplayModalTs(null);
            c.startReplaySelect();
          }}
          onClose={() => setReplayModalTs(null)}
        />
      ) : null}
      {!analyzeOnly && term.connected ? (
        <PositionsDock
          account={term.account}
          positions={term.positions}
          orders={term.orders}
          executions={term.executions}
          busyAction={term.busyAction}
          confirmEnabled={confirmEnabled}
          onSelectSymbol={setSymbolId}
          onModifyPosition={term.modifyPosition}
          onMoveToBreakeven={term.moveToBreakeven}
          onClosePosition={term.closePosition}
          onCloseAllPositions={term.closeAllPositions}
          onCancelOrder={term.cancelOrder}
          onCancelAllOrders={term.cancelAllOrders}
        />
      ) : null}
      {!analyzeOnly ? (
      <>
      <TerminalUnlockModal
        open={unlockModal.open}
        mode={unlockModal.mode}
        initialAccountId={unlockModal.accountId}
        activeSessionAccountId={term.session?.terminalAccountId || ''}
        unlockedSessions={term.unlockedSessions}
        terminalAccounts={term.terminalAccounts}
        poolHealth={term.poolHealth}
        onClose={() => setUnlockModal((cur) => ({ ...cur, open: false }))}
        onAddAccount={term.addAccount}
        onRemoveAccount={term.removeAccount}
        onSwitchAccount={(id) => {
          term.switchAccount(id);
          setTicketOpen(true);
        }}
        onForgetCredentials={term.forgetCredentials}
        onUnlock={async (args) => {
          await term.unlock(args);
          setTicketOpen(true);
        }}
      />
      <ConfirmModal
        open={Boolean(pendingModify) && !replayEngaged}
        title={pendingModify
          ? `${pendingModify.nextPrice === 0 ? 'Remove' : 'Update'} ${pendingModify.field === 'sl' ? 'Stop Loss' : 'Take Profit'} (#${pendingModify.pos.ticket})`
          : ''}
        tone={pendingModify?.nextPrice === 0 ? 'danger' : 'primary'}
        confirmLabel={pendingModify?.nextPrice === 0
          ? `Remove ${pendingModify?.field === 'sl' ? 'SL' : 'TP'}`
          : `Set ${pendingModify?.field === 'sl' ? 'SL' : 'TP'} @ ${pendingModify?.nextPrice?.toFixed(digits)}`}
        busyLabel="Updating MT5…"
        onClose={() => {
          if (pendingModify?.lineId && pendingModify.prevPrice > 0) {
            c.resetTerminalLinePrice(pendingModify.lineId, pendingModify.prevPrice);
          }
          setPendingModify(null);
        }}
        onConfirm={async () => {
          const target = pendingModify;
          if (!target) return;
          if (chartTradingBlocked()) {
            setPendingModify(null);
            return;
          }
          try {
            await term.modifyPosition(target.pos.ticket, { sl: target.nextSl, tp: target.nextTp });
          } catch {
            if (target.lineId && target.prevPrice > 0) {
              c.resetTerminalLinePrice(target.lineId, target.prevPrice);
            }
          } finally {
            setPendingModify(null);
          }
        }}
        message={pendingModify ? (
          <div className="kc-confirm-grid">
            <div><span>Position</span><strong>{pendingModify.pos.side.toUpperCase()} {Number(pendingModify.pos.volume).toFixed(2)} {pendingModify.pos.symbol}</strong></div>
            <div><span>Entry</span><strong>{Number(pendingModify.pos.price_open).toFixed(digits)}</strong></div>
            <div>
              <span>{pendingModify.field === 'sl' ? 'Stop Loss' : 'Take Profit'}</span>
              <strong>
                {pendingModify.prevPrice > 0 ? pendingModify.prevPrice.toFixed(digits) : 'None'}
                {' → '}
                {pendingModify.nextPrice > 0 ? pendingModify.nextPrice.toFixed(digits) : 'None'}
              </strong>
            </div>
            {pendingModify.estPnl != null ? (
              <div>
                <span>Est. P&amp;L at Level</span>
                <strong className={pendingModify.estPnl >= 0 ? 'is-good' : 'is-bad'}>
                  {pendingModify.estPnl >= 0 ? '+' : '-'}{currencyPrefix}{Math.abs(pendingModify.estPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </div>
            ) : null}
          </div>
        ) : ''}
      />
      </>
      ) : null}
      <ConfirmModal
        open={confirmClearDrawings}
        title="Remove all drawings"
        message="Remove all drawings on this symbol?"
        confirmLabel="Remove all"
        tone="danger"
        onClose={() => setConfirmClearDrawings(false)}
        onConfirm={() => {
          c.removeAll();
          setConfirmClearDrawings(false);
        }}
      />
    </div>
  );
}
