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
]);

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

/** Current latest revealed candle, or null when no candles are loaded. */
export function getCurrentBar(state) {
  if (!state || !Array.isArray(state.bars) || state.bars.length === 0) return null;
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

  for (let s = 0; s < count; s += 1) {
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

/** Compute comprehensive live replay statistics. */
export function computeReplayStats(state) {
  const quote = getReplayQuote(state);
  const floatingPnl = computeFloatingTotal(state.positions, quote);
  const equity = round(state.balance + floatingPnl, 2);
  const realizedPnl = round(state.balance - state.initialBalance, 2);
  const netPnl = round(equity - state.initialBalance, 2);
  const returnPct = state.initialBalance > 0 ? round((netPnl / state.initialBalance) * 100, 2) : 0;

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

  for (const t of state.closedTrades) {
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

  const totalTrades = state.closedTrades.length;
  const winRate = totalTrades > 0 ? round((wins / totalTrades) * 100, 1) : 0;
  const profitFactorInfinite = grossLoss === 0 && grossWin > 0;
  const profitFactor = grossLoss > 0 ? round(grossWin / grossLoss, 2) : null;
  const avgWin = wins > 0 ? round(grossWin / wins, 2) : 0;
  const avgLoss = losses > 0 ? round(-grossLoss / losses, 2) : 0;
  const expectancy = totalTrades > 0 ? round(realizedPnl / totalTrades, 2) : 0;
  const avgR = rCount > 0 ? round(rSum / rCount, 2) : null;
  const recoveryFactor = state.maxDrawdownUsd > 0 && realizedPnl > 0
    ? round(realizedPnl / state.maxDrawdownUsd, 2)
    : 0;

  return {
    initialBalance: state.initialBalance,
    balance: state.balance,
    floatingPnl,
    equity,
    realizedPnl,
    netPnl,
    returnPct,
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
    expectancy,
    avgR,
    maxDrawdownUsd: state.maxDrawdownUsd,
    maxDrawdownPct: state.maxDrawdownPct,
    recoveryFactor,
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
