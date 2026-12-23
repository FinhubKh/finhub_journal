/**
 * Pure, deterministic Manual Bar Replay paper-trading simulation engine
 * for Strategy Lab. Zero React or DOM dependencies.
 */

import { chartSymbol, timeframe } from '../chart/markets.js';
import { snapPriceToSpec } from '../terminalRisk.js';

export const DEFAULT_REPLAY_BALANCE = 10_000;

export const REPLAY_SPEEDS = Object.freeze([
  { id: '0.5', label: '0.5×', ms: 2000 },
  { id: '1', label: '1×', ms: 1000 },
  { id: '2', label: '2×', ms: 500 },
  { id: '5', label: '5×', ms: 200 },
  { id: '10', label: '10×', ms: 100 },
  { id: '20', label: '20×', ms: 50 },
]);

export const SESSION_JUMPS = Object.freeze([
  { id: 'london', label: 'London Open', hint: '07:00 UTC', utcHour: 7 },
  { id: 'ny', label: 'New York Open', hint: '13:00 UTC', utcHour: 13 },
  { id: 'asia', label: 'Asian Open', hint: '00:00 UTC', utcHour: 0 },
  { id: 'next_day', label: 'Next UTC Day', hint: '00:00 UTC', utcHour: null },
]);

export const REPLAY_STORAGE_KEY = 'finhub:v2:manual-replay-session:v1';

function round(n, digits = 2) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

/** Realistic simulated contract specs for every chart symbol. */
export function replaySymbolSpec(symbolId, refPrice = 0) {
  const sym = chartSymbol(symbolId);
  const price = Number(refPrice) > 0 ? Number(refPrice) : sym.base;

  switch (sym.id) {
    case 'XAUUSD':
      return {
        symbol: sym.id,
        digits: 2,
        point: 0.01,
        tick_size: 0.01,
        tick_value: 1, // 100 oz * $0.01 = $1.00 / tick / 1.00 lot
        contract_size: 100,
        quote_mode: 'usd',
        default_spread: 0.2,
        volume_min: 0.01,
        volume_max: 100,
        volume_step: 0.01,
      };
    case 'EURUSD':
    case 'GBPUSD':
      return {
        symbol: sym.id,
        digits: 5,
        point: 0.00001,
        tick_size: 0.00001,
        tick_value: 1, // 100,000 * 0.00001 = $1.00 / point ($10 / pip) / 1.00 lot
        contract_size: 100_000,
        quote_mode: 'usd',
        default_spread: sym.id === 'GBPUSD' ? 0.00012 : 0.0001,
        volume_min: 0.01,
        volume_max: 100,
        volume_step: 0.01,
      };
    case 'USDJPY': {
      const safePrice = price > 0 ? price : 150;
      return {
        symbol: sym.id,
        digits: 3,
        point: 0.001,
        tick_size: 0.001,
        // 100,000 * 0.001 = 100 JPY / point -> 100 / USDJPY in USD
        tick_value: 100 / safePrice,
        contract_size: 100_000,
        quote_mode: 'jpy_inverse',
        default_spread: 0.015,
        volume_min: 0.01,
        volume_max: 100,
        volume_step: 0.01,
      };
    }
    case 'NAS100':
    case 'US30':
      return {
        symbol: sym.id,
        digits: 1,
        point: 0.1,
        tick_size: 0.1,
        tick_value: 0.1, // $1.00 per 1.0 index point per 1.00 lot
        contract_size: 1,
        quote_mode: 'usd',
        default_spread: 1.5,
        volume_min: 0.01,
        volume_max: 100,
        volume_step: 0.01,
      };
    case 'BTCUSDT':
    case 'ETHUSDT':
      return {
        symbol: sym.id,
        digits: 2,
        point: 0.01,
        tick_size: 0.01,
        tick_value: 0.01, // 1 coin per 1.00 lot -> $1.00 per $1 move
        contract_size: 1,
        quote_mode: 'usd',
        default_spread: sym.id === 'BTCUSDT' ? 2.5 : 0.25,
        volume_min: 0.01,
        volume_max: 100,
        volume_step: 0.01,
      };
    default: {
      const point = 10 ** -sym.decimals;
      return {
        symbol: sym.id,
        digits: sym.decimals,
        point,
        tick_size: point,
        tick_value: 1,
        contract_size: 1 / point,
        quote_mode: 'usd',
        default_spread: 0,
        volume_min: 0.01,
        volume_max: 100,
        volume_step: 0.01,
      };
    }
  }
}

/** Signed USD P&L for a position from entryPrice to exitPrice at given lot volume. */
export function calcReplayPnlUsd({ symbolId, side, entryPrice, exitPrice, volume }) {
  const entry = Number(entryPrice);
  const exit = Number(exitPrice);
  const lots = Number(volume);
  if (!Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(lots) || lots <= 0 || exit <= 0) {
    return 0;
  }
  const spec = replaySymbolSpec(symbolId, exit);
  const dir = side === 'sell' ? -1 : 1;
  const priceDiff = (exit - entry) * dir;
  if (spec.quote_mode === 'jpy_inverse') {
    return round((priceDiff * spec.contract_size * lots) / exit, 2);
  }
  return round(priceDiff * spec.contract_size * lots, 2);
}

/** Value in USD per 1.0 price move for a given lot volume (for chart SL/TP drag labels). */
export function replayValuePerUnit(symbolId, volume, refPrice = 0) {
  const lots = Number(volume);
  if (!Number.isFinite(lots) || lots <= 0) return 0;
  const spec = replaySymbolSpec(symbolId, refPrice);
  if (spec.quote_mode === 'jpy_inverse') {
    const p = Number(refPrice) > 0 ? Number(refPrice) : 150;
    return (spec.contract_size * lots) / p;
  }
  return spec.contract_size * lots;
}

/** R-multiple achieved by a closed trade when an initial Stop Loss was defined. */
export function calcReplayR({ side, entryPrice, exitPrice, slPrice }) {
  const entry = Number(entryPrice);
  const exit = Number(exitPrice);
  const sl = Number(slPrice);
  if (!Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(sl) || sl <= 0) return null;
  const dir = side === 'sell' ? -1 : 1;
  const riskDist = (entry - sl) * dir;
  if (riskDist <= 0) return null;
  return round(((exit - entry) * dir) / riskDist, 2);
}

/** UTC trading session label matching Strategy Lab / Journal session buckets. */
export function sessionForTimestamp(ts) {
  const d = new Date(Number(ts) || 0);
  const h = d.getUTCHours();
  if (h >= 12 && h < 16) return 'Overlap';
  if (h >= 7 && h < 16) return 'London';
  if (h >= 13 && h < 21) return 'New York';
  return 'Asian';
}

function isoDateUtc(ts) {
  const d = new Date(Number(ts) || 0);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoTimeUtc(ts) {
  const d = new Date(Number(ts) || 0);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/** Current latest revealed candle (live forming candle if mid-candle, else closed bar). */
export function getCurrentBar(state) {
  if (!state) return null;
  if (state.formingBar) return state.formingBar;
  if (!Array.isArray(state.bars) || state.bars.length === 0) return null;
  const idx = Math.max(0, Math.min(state.cursorIndex, state.bars.length - 1));
  return state.bars[idx] || null;
}

/** Current bid/ask quote derived from the latest revealed bar's close. */
export function getReplayQuote(state) {
  const bar = getCurrentBar(state);
  if (!bar) return null;
  const spec = replaySymbolSpec(state.symbolId, bar.close);
  const spread = state.spreadEnabled ? spec.default_spread : 0;
  const half = spread / 2;
  const bid = round(bar.close - half, spec.digits);
  const ask = round(bar.close + half, spec.digits);
  return {
    symbol: spec.symbol,
    digits: spec.digits,
    mid: bar.close,
    bid,
    ask,
    spread: round(ask - bid, spec.digits),
    timestamp: bar.timestamp,
  };
}

/** Floating unrealized P&L for one open position at a given mark price / quote. */
export function positionFloatingPnl(pos, quoteOrPrice) {
  if (!pos) return 0;
  const exitPrice = typeof quoteOrPrice === 'object' && quoteOrPrice !== null
    ? (pos.side === 'buy' ? quoteOrPrice.bid : quoteOrPrice.ask)
    : Number(quoteOrPrice);
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) return 0;
  return calcReplayPnlUsd({
    symbolId: pos.symbol,
    side: pos.side,
    entryPrice: pos.openPrice,
    exitPrice,
    volume: pos.volume,
  });
}

function computeFloatingTotal(positions, quote) {
  if (!quote || !positions.length) return 0;
  return round(positions.reduce((sum, p) => sum + positionFloatingPnl(p, quote), 0), 2);
}

function updateDrawdownFields(state, balance, equity) {
  const peakEquity = Math.max(state.peakEquity, equity);
  const ddUsd = Math.max(0, round(peakEquity - equity, 2));
  const ddPct = peakEquity > 0 ? round((ddUsd / peakEquity) * 100, 2) : 0;
  return {
    peakEquity,
    maxDrawdownUsd: Math.max(state.maxDrawdownUsd, ddUsd),
    maxDrawdownPct: Math.max(state.maxDrawdownPct, ddPct),
  };
}

/** Create a clean Manual Replay session state. */
export function createReplayState({
  symbolId = 'XAUUSD',
  tfId = '15m',
  initialBalance = DEFAULT_REPLAY_BALANCE,
  spreadEnabled = false,
  bars = [],
  cursorIndex = 0,
} = {}) {
  const sym = chartSymbol(symbolId);
  const tf = timeframe(tfId);
  const cleanBars = Array.isArray(bars) ? bars : [];
  const safeBalance = Math.max(100, Number(initialBalance) || DEFAULT_REPLAY_BALANCE);
  const safeCursor = cleanBars.length > 0
    ? Math.max(0, Math.min(Number(cursorIndex) || 0, cleanBars.length - 1))
    : 0;
  const bar = cleanBars[safeCursor] || null;

  return {
    symbolId: sym.id,
    tfId: tf.id,
    initialBalance: round(safeBalance, 2),
    balance: round(safeBalance, 2),
    spreadEnabled: Boolean(spreadEnabled),
    bars: cleanBars,
    startIndex: safeCursor,
    cursorIndex: safeCursor,
    exactAnchorTs: bar ? bar.timestamp : null,
    pendingFullActiveBar: null,
    formingBar: null,
    formingProgress: 0,
    positions: [],
    pendingOrders: [],
    closedTrades: [],
    equityCurve: bar ? [{ timestamp: bar.timestamp, balance: round(safeBalance, 2), equity: round(safeBalance, 2) }] : [],
    peakEquity: round(safeBalance, 2),
    maxDrawdownUsd: 0,
    maxDrawdownPct: 0,
    nextId: 1,
  };
}

function validateStopsForEntry({ side, entryPrice, sl, tp, digits }) {
  const s = Number(sl) || 0;
  const t = Number(tp) || 0;
  const eStr = Number(entryPrice).toFixed(digits);
  if (s > 0) {
    if (side === 'buy' && s >= entryPrice) return `Buy Stop Loss must be below entry (${eStr})`;
    if (side === 'sell' && s <= entryPrice) return `Sell Stop Loss must be above entry (${eStr})`;
  }
  if (t > 0) {
    if (side === 'buy' && t <= entryPrice) return `Buy Take Profit must be above entry (${eStr})`;
    if (side === 'sell' && t >= entryPrice) return `Sell Take Profit must be below entry (${eStr})`;
  }
  return '';
}

/** Place a simulated Market, Limit, or Stop order at the current replay bar. */
export function placeReplayOrder(state, {
  side = 'buy',
  orderType = 'market', // 'market' | 'limit' | 'stop'
  volume = 0.1,
  entryPrice = 0,
  sl = 0,
  tp = 0,
  note = '',
} = {}) {
  const quote = getReplayQuote(state);
  if (!quote) return { ok: false, error: 'Load historical candles before placing an order.', state };
  const dir = side === 'sell' ? 'sell' : 'buy';
  const kind = orderType === 'limit' || orderType === 'stop' ? orderType : 'market';
  const spec = replaySymbolSpec(state.symbolId, quote.mid);
  const lots = round(Number(volume), 4);
  if (!Number.isFinite(lots) || lots < spec.volume_min || lots > spec.volume_max) {
    return { ok: false, error: `Lot size must be between ${spec.volume_min} and ${spec.volume_max}.`, state };
  }

  const slSnapped = Number(sl) > 0 ? snapPriceToSpec(sl, spec, spec.digits).value : 0;
  const tpSnapped = Number(tp) > 0 ? snapPriceToSpec(tp, spec, spec.digits).value : 0;

  if (kind === 'market') {
    const fillPrice = dir === 'buy' ? quote.ask : quote.bid;
    const stopErr = validateStopsForEntry({ side: dir, entryPrice: fillPrice, sl: slSnapped, tp: tpSnapped, digits: spec.digits });
    if (stopErr) return { ok: false, error: stopErr, state };

    const id = state.nextId;
    const pos = {
      id,
      symbol: state.symbolId,
      side: dir,
      volume: lots,
      openPrice: fillPrice,
      openTime: quote.timestamp,
      sl: slSnapped,
      tp: tpSnapped,
      initialSl: slSnapped,
      note: String(note || '').trim().slice(0, 120),
    };
    const nextPositions = [...state.positions, pos];
    const floating = computeFloatingTotal(nextPositions, quote);
    const equity = round(state.balance + floating, 2);
    const dd = updateDrawdownFields(state, state.balance, equity);
    return {
      ok: true,
      kind: 'position',
      id,
      position: pos,
      state: {
        ...state,
        positions: nextPositions,
        nextId: id + 1,
        ...dd,
      },
    };
  }

  const trigger = snapPriceToSpec(entryPrice, spec, spec.digits).value;
  if (!Number.isFinite(trigger) || trigger <= 0) {
    return { ok: false, error: 'Enter a valid trigger price for the pending order.', state };
  }
  if (kind === 'limit' && dir === 'buy' && trigger >= quote.ask) {
    return { ok: false, error: `Buy Limit must be below current price (${quote.ask.toFixed(spec.digits)}).`, state };
  }
  if (kind === 'limit' && dir === 'sell' && trigger <= quote.bid) {
    return { ok: false, error: `Sell Limit must be above current price (${quote.bid.toFixed(spec.digits)}).`, state };
  }
  if (kind === 'stop' && dir === 'buy' && trigger <= quote.ask) {
    return { ok: false, error: `Buy Stop must be above current price (${quote.ask.toFixed(spec.digits)}).`, state };
  }
  if (kind === 'stop' && dir === 'sell' && trigger >= quote.bid) {
    return { ok: false, error: `Sell Stop must be below current price (${quote.bid.toFixed(spec.digits)}).`, state };
  }
  const stopErr = validateStopsForEntry({ side: dir, entryPrice: trigger, sl: slSnapped, tp: tpSnapped, digits: spec.digits });
  if (stopErr) return { ok: false, error: stopErr, state };

  const id = state.nextId;
  const order = {
    id,
    symbol: state.symbolId,
    side: dir,
    orderType: kind,
    volume: lots,
    triggerPrice: trigger,
    sl: slSnapped,
    tp: tpSnapped,
    createdTime: quote.timestamp,
    note: String(note || '').trim().slice(0, 120),
  };
  return {
    ok: true,
    kind: 'order',
    id,
    order,
    state: {
      ...state,
      pendingOrders: [...state.pendingOrders, order],
      nextId: id + 1,
    },
  };
}

/** Check if a pending order triggers on `bar` and return its fill price (or null). */
function checkPendingTrigger(order, bar, halfSpread) {
  const trigger = order.triggerPrice;
  if (order.side === 'buy') {
    // Buy triggers on ask (bar prices + halfSpread)
    const barLowAsk = bar.low + halfSpread;
    const barHighAsk = bar.high + halfSpread;
    const barOpenAsk = bar.open + halfSpread;
    if (order.orderType === 'limit' && barLowAsk <= trigger) {
      return Math.min(barOpenAsk, trigger);
    }
    if (order.orderType === 'stop' && barHighAsk >= trigger) {
      return Math.max(barOpenAsk, trigger);
    }
    return null;
  }
  // Sell triggers on bid (bar prices - halfSpread)
  const barLowBid = bar.low - halfSpread;
  const barHighBid = bar.high - halfSpread;
  const barOpenBid = bar.open - halfSpread;
  if (order.orderType === 'limit' && barHighBid >= trigger) {
    return Math.max(barOpenBid, trigger);
  }
  if (order.orderType === 'stop' && barLowBid <= trigger) {
    return Math.min(barOpenBid, trigger);
  }
  return null;
}

/**
 * Evaluate SL / TP hit on `bar` for an open position.
 * Conservative rule: if BOTH SL and TP lie within the same bar's range, SL fills first.
 */
function checkPositionStopHit(pos, bar, halfSpread, digits, triggeredThisBar = false) {
  const sl = Number(pos.sl) || 0;
  const tp = Number(pos.tp) || 0;
  if (sl <= 0 && tp <= 0) return null;

  if (pos.side === 'buy') {
    // Long closes on Bid
    const lowBid = bar.low - halfSpread;
    const highBid = bar.high - halfSpread;
    const openBid = bar.open - halfSpread;
    const slHit = sl > 0 && lowBid <= sl;
    const tpHit = tp > 0 && highBid >= tp;
    if (slHit) {
      const fill = !triggeredThisBar && openBid <= sl ? openBid : sl;
      return { reason: 'sl', closePrice: round(fill, digits) };
    }
    if (tpHit) {
      const fill = !triggeredThisBar && openBid >= tp ? openBid : tp;
      return { reason: 'tp', closePrice: round(fill, digits) };
    }
    return null;
  }

  // Short closes on Ask
  const lowAsk = bar.low + halfSpread;
  const highAsk = bar.high + halfSpread;
  const openAsk = bar.open + halfSpread;
  const slHit = sl > 0 && highAsk >= sl;
  const tpHit = tp > 0 && lowAsk <= tp;
  if (slHit) {
    const fill = !triggeredThisBar && openAsk >= sl ? openAsk : sl;
    return { reason: 'sl', closePrice: round(fill, digits) };
  }
  if (tpHit) {
    const fill = !triggeredThisBar && openAsk <= tp ? openAsk : tp;
    return { reason: 'tp', closePrice: round(fill, digits) };
  }
  return null;
}

function makeClosedTrade(pos, closePrice, closeTime, closeReason) {
  const pnlUsd = calcReplayPnlUsd({
    symbolId: pos.symbol,
    side: pos.side,
    entryPrice: pos.openPrice,
    exitPrice: closePrice,
    volume: pos.volume,
  });
  const rMultiple = calcReplayR({
    side: pos.side,
    entryPrice: pos.openPrice,
    exitPrice: closePrice,
    slPrice: pos.initialSl || pos.sl,
  });
  return {
    id: pos.id,
    symbol: pos.symbol,
    side: pos.side,
    volume: pos.volume,
    openPrice: pos.openPrice,
    closePrice,
    openTime: pos.openTime,
    closeTime,
    sl: pos.sl,
    tp: pos.tp,
    initialSl: pos.initialSl || pos.sl,
    pnlUsd,
    rMultiple,
    closeReason,
    session: sessionForTimestamp(closeTime),
    note: pos.note || '',
  };
}

/** Advance replay by `steps` bars (default 1), simulating pending fills and SL/TP bar-by-bar. */
export function stepReplayBar(state, steps = 1) {
  const count = Math.max(1, Math.floor(Number(steps) || 1));
  if (!state.bars.length || state.cursorIndex >= state.bars.length - 1) {
    return { state, events: [], advanced: 0, reachedEnd: true };
  }

  let cur = state;
  const events = [];
  let advanced = 0;

  // If current bar was clamped during an upward MTF switch, finish it first before opening the next bar.
  let remainingSteps = count;
  if (cur.pendingFullActiveBar && remainingSteps > 0) {
    const full = cur.pendingFullActiveBar;
    const clamped = cur.bars[cur.cursorIndex];
    const tickRes = applyReplayTick(cur, {
      targetIndex: cur.cursorIndex,
      bar: full,
      prevPrice: clamped ? clamped.close : full.open,
      tickPrice: full.close,
      progress: 1,
      isFinalTick: true,
    });
    const nextBars = tickRes.state.bars.slice();
    nextBars[cur.cursorIndex] = full;
    cur = {
      ...tickRes.state,
      bars: nextBars,
      exactAnchorTs: full.timestamp,
      pendingFullActiveBar: null,
    };
    events.push(...tickRes.events);
    advanced += 1;
    remainingSteps -= 1;
  }

  for (let s = 0; s < remainingSteps; s += 1) {
    if (cur.cursorIndex >= cur.bars.length - 1) break;
    const nextIdx = cur.cursorIndex + 1;
    const bar = cur.bars[nextIdx];
    const spec = replaySymbolSpec(cur.symbolId, bar.close);
    const halfSpread = cur.spreadEnabled ? spec.default_spread / 2 : 0;

    let balance = cur.balance;
    let nextId = cur.nextId;
    const remainingOrders = [];
    const openPositions = [...cur.positions];
    const newClosed = [];
    const triggeredIds = new Set();

    // 1. Evaluate pending orders against this bar's OHLC range
    for (const order of cur.pendingOrders) {
      const fill = checkPendingTrigger(order, bar, halfSpread);
      if (fill != null) {
        const fillPrice = round(fill, spec.digits);
        const pos = {
          id: nextId,
          symbol: order.symbol,
          side: order.side,
          volume: order.volume,
          openPrice: fillPrice,
          openTime: bar.timestamp,
          sl: order.sl,
          tp: order.tp,
          initialSl: order.sl,
          note: order.note || '',
        };
        nextId += 1;
        triggeredIds.add(pos.id);
        openPositions.push(pos);
        events.push({ type: 'order_filled', orderId: order.id, positionId: pos.id, side: pos.side, price: fillPrice, timestamp: bar.timestamp });
      } else {
        remainingOrders.push(order);
      }
    }

    // 2. Evaluate SL / TP on every open position
    const survivingPositions = [];
    for (const pos of openPositions) {
      const hit = checkPositionStopHit(pos, bar, halfSpread, spec.digits, triggeredIds.has(pos.id));
      if (hit) {
        const closed = makeClosedTrade(pos, hit.closePrice, bar.timestamp, hit.reason);
        balance = round(balance + closed.pnlUsd, 2);
        newClosed.push(closed);
        events.push({
          type: hit.reason === 'tp' ? 'tp_hit' : 'sl_hit',
          positionId: pos.id,
          side: pos.side,
          closePrice: hit.closePrice,
          pnlUsd: closed.pnlUsd,
          timestamp: bar.timestamp,
        });
      } else {
        survivingPositions.push(pos);
      }
    }

    const nextQuote = {
      bid: round(bar.close - halfSpread, spec.digits),
      ask: round(bar.close + halfSpread, spec.digits),
    };
    const floating = computeFloatingTotal(survivingPositions, nextQuote);
    const equity = round(balance + floating, 2);
    const dd = updateDrawdownFields(cur, balance, equity);

    // Keep equity curve compact (record every bar with trade activity, or every 5 bars, or final bar)
    const shouldRecordPoint = newClosed.length > 0
      || survivingPositions.length > 0
      || (nextIdx - cur.startIndex) % 5 === 0
      || nextIdx === cur.bars.length - 1;
    const equityCurve = shouldRecordPoint
      ? [...cur.equityCurve, { timestamp: bar.timestamp, balance, equity }]
      : cur.equityCurve;

    cur = {
      ...cur,
      cursorIndex: nextIdx,
      exactAnchorTs: bar.timestamp,
      pendingFullActiveBar: null,
      formingBar: null,
      formingProgress: 0,
      balance,
      positions: survivingPositions,
      pendingOrders: remainingOrders,
      closedTrades: newClosed.length ? [...cur.closedTrades, ...newClosed] : cur.closedTrades,
      equityCurve,
      nextId,
      ...dd,
    };
    advanced += 1;
  }

  return {
    state: cur,
    events,
    advanced,
    reachedEnd: cur.cursorIndex >= cur.bars.length - 1,
  };
}

/**
 * Simulate one live intrabar tick as a candle breathes and forms in real time.
 * Evaluates pending order fills & SL/TP triggers against the live tick segment [prevPrice, tickPrice],
 * updates floating P&L & drawdown, and closes the candle on `isFinalTick`.
 */
export function applyReplayTick(state, {
  targetIndex,
  bar,
  tickPrice,
  prevPrice,
  progress = 0,
  isFinalTick = false,
} = {}) {
  if (!state || !bar || !Number.isFinite(Number(tickPrice))) {
    return { state, events: [], closedCandle: false, reachedEnd: false };
  }
  const price = Number(tickPrice);
  const prev = Number.isFinite(Number(prevPrice)) ? Number(prevPrice) : price;
  const spec = replaySymbolSpec(state.symbolId, price);
  const halfSpread = state.spreadEnabled ? spec.default_spread / 2 : 0;

  const segBar = {
    timestamp: bar.timestamp,
    open: prev,
    high: Math.max(prev, price),
    low: Math.min(prev, price),
    close: price,
  };

  let balance = state.balance;
  let nextId = state.nextId;
  const events = [];
  const remainingOrders = [];
  const openPositions = [...state.positions];
  const newClosed = [];
  const triggeredIds = new Set();

  for (const order of state.pendingOrders) {
    const fill = checkPendingTrigger(order, segBar, halfSpread);
    if (fill != null) {
      const fillPrice = round(fill, spec.digits);
      const pos = {
        id: nextId,
        symbol: order.symbol,
        side: order.side,
        volume: order.volume,
        openPrice: fillPrice,
        openTime: bar.timestamp,
        sl: order.sl,
        tp: order.tp,
        initialSl: order.sl,
        note: order.note || '',
      };
      nextId += 1;
      triggeredIds.add(pos.id);
      openPositions.push(pos);
      events.push({
        type: 'order_filled',
        orderId: order.id,
        positionId: pos.id,
        side: pos.side,
        price: fillPrice,
        timestamp: bar.timestamp,
      });
    } else {
      remainingOrders.push(order);
    }
  }

  const survivingPositions = [];
  for (const pos of openPositions) {
    const hit = checkPositionStopHit(pos, segBar, halfSpread, spec.digits, triggeredIds.has(pos.id));
    if (hit) {
      const closed = makeClosedTrade(pos, hit.closePrice, bar.timestamp, hit.reason);
      balance = round(balance + closed.pnlUsd, 2);
      newClosed.push(closed);
      events.push({
        type: hit.reason === 'tp' ? 'tp_hit' : 'sl_hit',
        positionId: pos.id,
        side: pos.side,
        closePrice: hit.closePrice,
        pnlUsd: closed.pnlUsd,
        timestamp: bar.timestamp,
      });
    } else {
      survivingPositions.push(pos);
    }
  }

  const nextQuote = {
    bid: round(price - halfSpread, spec.digits),
    ask: round(price + halfSpread, spec.digits),
  };
  const floating = computeFloatingTotal(survivingPositions, nextQuote);
  const equity = round(balance + floating, 2);
  const dd = updateDrawdownFields(state, balance, equity);

  const rawTarget = Number.isFinite(Number(targetIndex)) ? Number(targetIndex) : (state.cursorIndex + 1);
  const nextCursor = isFinalTick
    ? Math.max(state.cursorIndex, Math.min(rawTarget, state.bars.length - 1))
    : state.cursorIndex;

  const shouldRecordPoint = newClosed.length > 0
    || (isFinalTick && (
      survivingPositions.length > 0
      || (nextCursor - state.startIndex) % 5 === 0
      || nextCursor === state.bars.length - 1
    ));
  const equityCurve = shouldRecordPoint
    ? [...state.equityCurve, { timestamp: bar.timestamp, balance, equity }]
    : state.equityCurve;

  const nextState = {
    ...state,
    cursorIndex: nextCursor,
    exactAnchorTs: bar.timestamp,
    pendingFullActiveBar: isFinalTick ? null : state.pendingFullActiveBar,
    formingBar: isFinalTick ? null : bar,
    formingProgress: isFinalTick ? 0 : progress,
    balance,
    positions: survivingPositions,
    pendingOrders: remainingOrders,
    closedTrades: newClosed.length ? [...state.closedTrades, ...newClosed] : state.closedTrades,
    equityCurve,
    nextId,
    ...dd,
  };

  return {
    state: nextState,
    events,
    closedCandle: isFinalTick,
    reachedEnd: isFinalTick && nextCursor >= state.bars.length - 1,
  };
}

/** Modify SL / TP on an open simulated position (validates against current bar quote). */
export function modifyReplayPosition(state, positionId, { sl, tp } = {}) {
  const quote = getReplayQuote(state);
  const pos = state.positions.find((p) => p.id === positionId);
  if (!pos || !quote) return { ok: false, error: 'Position not found.', state };
  const spec = replaySymbolSpec(state.symbolId, quote.mid);
  const curClosePrice = pos.side === 'buy' ? quote.bid : quote.ask;

  const nextSl = sl === undefined ? pos.sl : (Number(sl) > 0 ? snapPriceToSpec(sl, spec, spec.digits).value : 0);
  const nextTp = tp === undefined ? pos.tp : (Number(tp) > 0 ? snapPriceToSpec(tp, spec, spec.digits).value : 0);

  if (nextSl > 0) {
    if (pos.side === 'buy' && nextSl >= curClosePrice) {
      return { ok: false, error: `Buy SL must be below current price (${curClosePrice.toFixed(spec.digits)}).`, state };
    }
    if (pos.side === 'sell' && nextSl <= curClosePrice) {
      return { ok: false, error: `Sell SL must be above current price (${curClosePrice.toFixed(spec.digits)}).`, state };
    }
  }
  if (nextTp > 0) {
    if (pos.side === 'buy' && nextTp <= curClosePrice) {
      return { ok: false, error: `Buy TP must be above current price (${curClosePrice.toFixed(spec.digits)}).`, state };
    }
    if (pos.side === 'sell' && nextTp >= curClosePrice) {
      return { ok: false, error: `Sell TP must be below current price (${curClosePrice.toFixed(spec.digits)}).`, state };
    }
  }

  const nextPositions = state.positions.map((p) => (
    p.id === positionId
      ? { ...p, sl: nextSl, tp: nextTp, initialSl: p.initialSl || nextSl }
      : p
  ));
  return { ok: true, state: { ...state, positions: nextPositions } };
}

/** Move an open position's Stop Loss to its entry price (breakeven). */
export function moveReplayToBreakeven(state, positionId) {
  const pos = state.positions.find((p) => p.id === positionId);
  if (!pos) return { ok: false, error: 'Position not found.', state };
  return modifyReplayPosition(state, positionId, { sl: pos.openPrice });
}

/** Close all or part of an open position at the current replay bar quote. */
export function closeReplayPosition(state, positionId, { volume = null, reason = 'manual' } = {}) {
  const quote = getReplayQuote(state);
  const pos = state.positions.find((p) => p.id === positionId);
  if (!pos || !quote) return { ok: false, error: 'Position not found.', state };
  const spec = replaySymbolSpec(state.symbolId, quote.mid);

  const reqVol = volume == null ? pos.volume : round(Number(volume), 4);
  if (!Number.isFinite(reqVol) || reqVol < spec.volume_min) {
    return { ok: false, error: 'Invalid close volume.', state };
  }
  const closeVol = Math.min(pos.volume, reqVol);
  const remainVol = round(pos.volume - closeVol, 4);
  const isPartial = remainVol >= spec.volume_min;
  const closePrice = pos.side === 'buy' ? quote.bid : quote.ask;

  const closedTrade = makeClosedTrade(
    { ...pos, volume: closeVol },
    closePrice,
    quote.timestamp,
    isPartial ? 'partial' : reason,
  );
  const balance = round(state.balance + closedTrade.pnlUsd, 2);
  const nextPositions = isPartial
    ? state.positions.map((p) => (p.id === positionId ? { ...p, volume: remainVol } : p))
    : state.positions.filter((p) => p.id !== positionId);

  const floating = computeFloatingTotal(nextPositions, quote);
  const equity = round(balance + floating, 2);
  const dd = updateDrawdownFields(state, balance, equity);

  return {
    ok: true,
    closedTrade,
    state: {
      ...state,
      balance,
      positions: nextPositions,
      closedTrades: [...state.closedTrades, closedTrade],
      equityCurve: [...state.equityCurve, { timestamp: quote.timestamp, balance, equity }],
      ...dd,
    },
  };
}

/** Close every open position at the current replay bar quote. */
export function closeAllReplayPositions(state) {
  if (!state.positions.length) return { ok: true, closedCount: 0, state };
  let cur = state;
  let closedCount = 0;
  for (const pos of state.positions) {
    const res = closeReplayPosition(cur, pos.id, { reason: 'close_all' });
    if (res.ok) {
      cur = res.state;
      closedCount += 1;
    }
  }
  return { ok: true, closedCount, state: cur };
}

export function cancelReplayOrder(state, orderId) {
  const nextOrders = state.pendingOrders.filter((o) => o.id !== orderId);
  return { ok: nextOrders.length !== state.pendingOrders.length, state: { ...state, pendingOrders: nextOrders } };
}

export function cancelAllReplayOrders(state) {
  return { ok: true, state: { ...state, pendingOrders: [] } };
}

/**
 * Cut/jump the replay cursor to a specific bar index (e.g. clicking a candle on the chart).
 * Resets simulated trades cleanly so there is zero look-ahead contamination.
 */
export function cutReplayAtIndex(state, nextIndex) {
  return createReplayState({
    symbolId: state.symbolId,
    tfId: state.tfId,
    initialBalance: state.initialBalance,
    spreadEnabled: state.spreadEnabled,
    bars: state.bars,
    cursorIndex: nextIndex,
  });
}

/** Append newly loaded future bars to the replay buffer without disturbing active session state. */
export function appendFutureBars(state, extraBars) {
  if (!Array.isArray(extraBars) || extraBars.length === 0) return state;
  const existingLast = state.bars.length ? state.bars[state.bars.length - 1].timestamp : -Infinity;
  const fresh = extraBars.filter((b) => Number.isFinite(b?.timestamp) && b.timestamp > existingLast);
  if (!fresh.length) return state;
  return {
    ...state,
    bars: [...state.bars, ...fresh],
  };
}

/**
 * Clamp the active higher-timeframe bar using only already-revealed lower-timeframe bars
 * so switching UP in timeframe (e.g. 15m -> 1h) never leaks unrevealed future wicks or closes.
 */
export function clampActiveHtfBar(htfBars, cursorIndex, nextTfMs, revealedLtfBars) {
  if (!Array.isArray(htfBars) || !htfBars.length) return htfBars;
  const idx = Math.max(0, Math.min(cursorIndex, htfBars.length - 1));
  const active = htfBars[idx];
  if (!active || !Array.isArray(revealedLtfBars) || !revealedLtfBars.length) return htfBars;

  const bucketStart = active.timestamp;
  const bucketEnd = bucketStart + nextTfMs;
  const inside = revealedLtfBars.filter((b) => b.timestamp >= bucketStart && b.timestamp < bucketEnd);
  if (!inside.length) return htfBars;

  let high = inside[0].high;
  let low = inside[0].low;
  let volume = 0;
  for (const b of inside) {
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    volume += Number(b.volume) || 0;
  }
  const clamped = {
    timestamp: active.timestamp,
    open: inside[0].open,
    high,
    low,
    close: inside[inside.length - 1].close,
    volume,
  };
  const copy = htfBars.slice();
  copy[idx] = clamped;
  return copy;
}

/**
 * Switch chart timeframe mid-session WITHOUT losing open positions, pending orders,
 * closed trade history, balance, or equity curve. Clamps the active HTF candle when
 * switching up in timeframe so zero future price action leaks.
 */
export function switchReplayTimeframe(state, { nextTfId, nextBars, anchorTs, revealedPrevBars = null } = {}) {
  const prevTf = timeframe(state.tfId);
  const nextTf = timeframe(nextTfId);
  if (!Array.isArray(nextBars) || nextBars.length === 0) return state;

  const targetTs = Number.isFinite(Number(anchorTs))
    ? Number(anchorTs)
    : (getCurrentBar(state)?.timestamp ?? nextBars[0].timestamp);

  let nextCursor = 0;
  for (let i = 0; i < nextBars.length; i += 1) {
    if (nextBars[i].timestamp <= targetTs) nextCursor = i;
    else break;
  }

  let barsToUse = nextBars;
  let pendingFullActiveBar = null;
  if (nextTf.ms > prevTf.ms && Array.isArray(revealedPrevBars) && revealedPrevBars.length) {
    const originalFull = nextBars[nextCursor];
    barsToUse = clampActiveHtfBar(nextBars, nextCursor, nextTf.ms, revealedPrevBars);
    const clampedBar = barsToUse[nextCursor];
    if (
      originalFull
      && clampedBar
      && (
        clampedBar.high !== originalFull.high
        || clampedBar.low !== originalFull.low
        || clampedBar.close !== originalFull.close
      )
    ) {
      pendingFullActiveBar = originalFull;
    }
  }

  const startBarTs = state.bars[state.startIndex]?.timestamp ?? targetTs;
  let nextStartIndex = 0;
  for (let i = 0; i < barsToUse.length; i += 1) {
    if (barsToUse[i].timestamp <= startBarTs) nextStartIndex = i;
    else break;
  }
  nextStartIndex = Math.min(nextStartIndex, nextCursor);

  return {
    ...state,
    tfId: nextTf.id,
    bars: barsToUse,
    startIndex: nextStartIndex,
    cursorIndex: nextCursor,
    exactAnchorTs: targetTs,
    pendingFullActiveBar,
    formingBar: null,
    formingProgress: 0,
  };
}

/**
 * Find the next bar index after `cursorIndex` that enters a target UTC trading session
 * ('london' = 07:00, 'ny' = 13:00, 'asia' = 00:00, 'next_day' = next UTC day), or -1 if none ahead.
 */
export function findNextSessionIndex(bars, cursorIndex, target = 'london') {
  if (!Array.isArray(bars) || cursorIndex < 0 || cursorIndex >= bars.length - 1) return -1;
  const curBar = bars[cursorIndex];
  const curDate = new Date(curBar.timestamp);
  const curDayKey = `${curDate.getUTCFullYear()}-${curDate.getUTCMonth()}-${curDate.getUTCDate()}`;

  if (target === 'next_day' || target === 'asia') {
    for (let i = cursorIndex + 1; i < bars.length; i += 1) {
      const d = new Date(bars[i].timestamp);
      const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
      if (dayKey !== curDayKey) return i;
    }
    return -1;
  }

  const targetHour = target === 'ny' ? 13 : 7;
  let prevHour = curDate.getUTCHours();
  let prevDayKey = curDayKey;

  for (let i = cursorIndex + 1; i < bars.length; i += 1) {
    const d = new Date(bars[i].timestamp);
    const h = d.getUTCHours();
    const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
    const crossedToday = dayKey === prevDayKey && prevHour < targetHour && h >= targetHour;
    const newDayAtOrAfter = dayKey !== prevDayKey && h >= targetHour;
    if (crossedToday || newDayAtOrAfter) return i;
    prevHour = h;
    prevDayKey = dayKey;
  }
  return -1;
}

/** Serialize active Manual Replay session compactly (without raw OHLC bars) for localStorage. */
export function serializeReplaySession(state) {
  const curBar = getCurrentBar(state);
  const startBar = state?.bars?.[state.startIndex] || curBar;
  if (!state || !curBar) return null;
  const curve = Array.isArray(state.equityCurve) ? state.equityCurve : [];
  const compactCurve = curve.length > 250 ? curve.slice(-250) : curve;
  return {
    version: 1,
    savedAt: Date.now(),
    symbolId: state.symbolId,
    tfId: state.tfId,
    startTs: startBar?.timestamp ?? curBar.timestamp,
    cursorTs: curBar.timestamp,
    initialBalance: state.initialBalance,
    balance: state.balance,
    spreadEnabled: Boolean(state.spreadEnabled),
    positions: state.positions || [],
    pendingOrders: state.pendingOrders || [],
    closedTrades: state.closedTrades || [],
    equityCurve: compactCurve,
    peakEquity: state.peakEquity,
    maxDrawdownUsd: state.maxDrawdownUsd,
    maxDrawdownPct: state.maxDrawdownPct,
    nextId: state.nextId || 1,
  };
}

/** Parse and validate a serialized Manual Replay session from localStorage (or return null). */
export function deserializeReplaySession(raw) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || obj.version !== 1) return null;
    if (!obj.symbolId || !obj.tfId || !Number.isFinite(Number(obj.cursorTs))) return null;
    const hasActivity = (Array.isArray(obj.positions) && obj.positions.length > 0)
      || (Array.isArray(obj.pendingOrders) && obj.pendingOrders.length > 0)
      || (Array.isArray(obj.closedTrades) && obj.closedTrades.length > 0);
    if (!hasActivity) return null;
    return obj;
  } catch {
    return null;
  }
}

/** Rehydrate a saved session payload onto a freshly loaded candle window. */
export function rehydrateReplayState(saved, { bars, cursorIndex, startIndex } = {}) {
  const cleanBars = Array.isArray(bars) ? bars : [];
  const safeCursor = cleanBars.length ? Math.max(0, Math.min(cursorIndex ?? 0, cleanBars.length - 1)) : 0;
  const safeStart = cleanBars.length ? Math.max(0, Math.min(startIndex ?? safeCursor, safeCursor)) : 0;
  return {
    symbolId: chartSymbol(saved.symbolId).id,
    tfId: timeframe(saved.tfId).id,
    initialBalance: Math.max(100, Number(saved.initialBalance) || DEFAULT_REPLAY_BALANCE),
    balance: Number(saved.balance) || DEFAULT_REPLAY_BALANCE,
    spreadEnabled: Boolean(saved.spreadEnabled),
    bars: cleanBars,
    startIndex: safeStart,
    cursorIndex: safeCursor,
    exactAnchorTs: cleanBars[safeCursor]?.timestamp ?? null,
    pendingFullActiveBar: null,
    formingBar: null,
    formingProgress: 0,
    positions: Array.isArray(saved.positions) ? saved.positions : [],
    pendingOrders: Array.isArray(saved.pendingOrders) ? saved.pendingOrders : [],
    closedTrades: Array.isArray(saved.closedTrades) ? saved.closedTrades : [],
    equityCurve: Array.isArray(saved.equityCurve) ? saved.equityCurve : [],
    peakEquity: Number(saved.peakEquity) || Number(saved.initialBalance) || DEFAULT_REPLAY_BALANCE,
    maxDrawdownUsd: Number(saved.maxDrawdownUsd) || 0,
    maxDrawdownPct: Number(saved.maxDrawdownPct) || 0,
    nextId: Number(saved.nextId) || 1,
  };
}

/**
 * Compute trade-history-only statistics (O(closedTrades)).
 * Memoize on `state.closedTrades` so 10×/20× playback never rescans closed trades on every bar.
 */
export function computeClosedStats(closedTrades = []) {
  let wins = 0;
  let losses = 0;
  let beCount = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let bestTrade = 0;
  let worstTrade = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxConsWins = 0;
  let maxConsLosses = 0;
  let longCount = 0;
  let longWins = 0;
  let shortCount = 0;
  let shortWins = 0;
  let rSum = 0;
  let rCount = 0;

  for (const t of closedTrades) {
    const p = Number(t.pnlUsd) || 0;
    if (p > 0) {
      wins += 1;
      grossWin += p;
      bestTrade = Math.max(bestTrade, p);
      curWinStreak += 1;
      curLossStreak = 0;
      maxConsWins = Math.max(maxConsWins, curWinStreak);
    } else if (p < 0) {
      losses += 1;
      grossLoss += Math.abs(p);
      worstTrade = Math.min(worstTrade, p);
      curLossStreak += 1;
      curWinStreak = 0;
      maxConsLosses = Math.max(maxConsLosses, curLossStreak);
    } else {
      beCount += 1;
      curWinStreak = 0;
      curLossStreak = 0;
    }

    if (t.side === 'buy') {
      longCount += 1;
      if (p > 0) longWins += 1;
    } else {
      shortCount += 1;
      if (p > 0) shortWins += 1;
    }

    if (Number.isFinite(t.rMultiple)) {
      rSum += t.rMultiple;
      rCount += 1;
    }
  }

  const totalTrades = closedTrades.length;
  const winRate = totalTrades > 0 ? round((wins / totalTrades) * 100, 1) : 0;
  const profitFactorInfinite = grossLoss === 0 && grossWin > 0;
  const profitFactor = grossLoss > 0 ? round(grossWin / grossLoss, 2) : null;
  const avgWin = wins > 0 ? round(grossWin / wins, 2) : 0;
  const avgLoss = losses > 0 ? round(-grossLoss / losses, 2) : 0;
  const avgR = rCount > 0 ? round(rSum / rCount, 2) : null;

  return {
    totalTrades,
    wins,
    losses,
    beCount,
    winRate,
    grossWin: round(grossWin, 2),
    grossLoss: round(grossLoss, 2),
    profitFactor,
    profitFactorInfinite,
    avgWin,
    avgLoss,
    avgR,
    bestTrade: round(bestTrade, 2),
    worstTrade: round(worstTrade, 2),
    maxConsWins,
    maxConsLosses,
    longCount,
    longWr: longCount > 0 ? Math.round((longWins / longCount) * 100) : 0,
    shortCount,
    shortWr: shortCount > 0 ? Math.round((shortWins / shortCount) * 100) : 0,
  };
}

/** Combine memoized `closedStats` with O(openPositions) live mark-to-market equity. */
export function combineLiveStats(closedStats, state) {
  const quote = getReplayQuote(state);
  const floatingPnl = computeFloatingTotal(state.positions, quote);
  const equity = round(state.balance + floatingPnl, 2);
  const realizedPnl = round(state.balance - state.initialBalance, 2);
  const netPnl = round(equity - state.initialBalance, 2);
  const returnPct = state.initialBalance > 0 ? round((netPnl / state.initialBalance) * 100, 2) : 0;
  const expectancy = closedStats.totalTrades > 0 ? round(realizedPnl / closedStats.totalTrades, 2) : 0;
  const recoveryFactor = state.maxDrawdownUsd > 0 && realizedPnl > 0
    ? round(realizedPnl / state.maxDrawdownUsd, 2)
    : 0;

  return {
    ...closedStats,
    initialBalance: state.initialBalance,
    balance: state.balance,
    floatingPnl,
    equity,
    realizedPnl,
    netPnl,
    returnPct,
    expectancy,
    maxDrawdownUsd: state.maxDrawdownUsd,
    maxDrawdownPct: state.maxDrawdownPct,
    recoveryFactor,
  };
}

/** Compute comprehensive live replay statistics. */
export function computeReplayStats(state) {
  return combineLiveStats(computeClosedStats(state.closedTrades), state);
}

/**
 * Convert a completed Manual Replay session into the exact payload expected by
 * `createBacktest(...)` in `src/api/backtests.js` so it integrates natively with
 * Strategy Lab Ranking, Equity Comparison, Detail Overview, Heatmap, Calendar, and Share!
 */
export function buildReplayBacktestPayload({ name, state }) {
  const stats = computeReplayStats(state);
  const trades = [];
  const dailyMap = new Map();
  const symbolMap = new Map();
  const sessionMap = new Map();
  const dirMap = new Map();

  for (const t of state.closedTrades) {
    const date = isoDateUtc(t.closeTime);
    const time = isoTimeUtc(t.closeTime);
    const result = t.pnlUsd > 0 ? 'win' : t.pnlUsd < 0 ? 'loss' : 'be';
    const direction = t.side === 'sell' ? 'short' : 'long';
    const session = t.session || sessionForTimestamp(t.closeTime);

    trades.push({
      date,
      time,
      deal: `R-${t.id}`,
      symbol: t.symbol,
      direction,
      volume: t.volume,
      price: t.closePrice,
      commission: 0,
      swap: 0,
      pnl_usd: round(t.pnlUsd, 2),
      result,
      session,
    });

    const dRow = dailyMap.get(date) || { date, pnl_usd: 0, trade_count: 0, wins: 0, losses: 0, be_count: 0 };
    dRow.pnl_usd += t.pnlUsd;
    dRow.trade_count += 1;
    if (t.pnlUsd > 0) dRow.wins += 1;
    else if (t.pnlUsd < 0) dRow.losses += 1;
    else dRow.be_count += 1;
    dailyMap.set(date, dRow);

    const addBucket = (map, key) => {
      const b = map.get(key) || { count: 0, wins: 0, pnl: 0 };
      b.count += 1;
      if (t.pnlUsd > 0) b.wins += 1;
      b.pnl += t.pnlUsd;
      map.set(key, b);
    };
    addBucket(symbolMap, t.symbol);
    addBucket(sessionMap, session);
    addBucket(dirMap, direction === 'long' ? 'Long' : 'Short');
  }

  const dailyRows = [...dailyMap.values()]
    .map((d) => ({ ...d, pnl_usd: round(d.pnl_usd, 2) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const toBuckets = (map) => [...map.entries()].map(([bucketName, b]) => ({
    name: bucketName,
    count: b.count,
    pnl: round(b.pnl, 2),
    wr: b.count > 0 ? Math.round((b.wins / b.count) * 100) : 0,
  }));

  const startBar = state.bars[state.startIndex] || state.bars[0];
  const endBar = getCurrentBar(state);
  const rangeFrom = dailyRows[0]?.date || (startBar ? isoDateUtc(startBar.timestamp) : null);
  const rangeTo = dailyRows[dailyRows.length - 1]?.date || (endBar ? isoDateUtc(endBar.timestamp) : null);

  return {
    name: String(name || `${state.symbolId} ${state.tfId} Manual Replay`).trim(),
    currency: 'usd',
    reportMeta: {
      symbol: state.symbolId,
      rangeFrom,
      rangeTo,
      totalPnl: stats.realizedPnl,
      tradeCount: stats.totalTrades,
      wins: stats.wins,
      losses: stats.losses,
      beCount: stats.beCount,
      profitFactor: stats.profitFactor,
      profitFactorInfinite: stats.profitFactorInfinite,
      breakdown: {
        symbol: toBuckets(symbolMap),
        session: toBuckets(sessionMap),
        direction: toBuckets(dirMap),
        outcome: [
          { name: 'Winning trades', count: stats.wins, pnl: stats.grossWin, wr: 100 },
          { name: 'Losing trades', count: stats.losses, pnl: -stats.grossLoss, wr: 0 },
        ],
        maxTradeProfit: stats.bestTrade,
        sharpeRatio: null,
        recoveryFactor: stats.recoveryFactor,
        maxDdAmount: stats.maxDrawdownUsd,
        maxDdPercent: stats.maxDrawdownPct,
        largestLoss: stats.worstTrade,
        maxConsWins: stats.maxConsWins,
        maxConsLosses: stats.maxConsLosses,
        longCount: stats.longCount,
        longWr: stats.longWr,
        shortCount: stats.shortCount,
        shortWr: stats.shortWr,
        initialDeposit: stats.initialBalance,
        source: 'manual_replay',
        timeframe: state.tfId,
      },
      trades,
    },
    dailyRows,
  };
}
