import { chartSymbol, timeframe } from './markets.js';
import { chartRelayHttpBase } from './relay.js';

const TICK_FLAG_BUY = 32;
const TICK_FLAG_SELL = 64;

const BIN_BY_SYMBOL = Object.freeze({
  XAUUSD: 0.1,
  EURUSD: 0.0001,
  GBPUSD: 0.0001,
  USDJPY: 0.01,
  NAS100: 1,
  US30: 1,
});

export function footprintBinSize(symbolId) {
  return BIN_BY_SYMBOL[String(symbolId || '').toUpperCase()] || 0.1;
}

export function supportsFootprint(symbolId) {
  return chartSymbol(symbolId).provider === 'relay';
}

function roundBin(price, binSize) {
  const steps = Math.floor((Number(price) + binSize * 1e-8) / binSize);
  return Number((steps * binSize).toFixed(8));
}

function barOpen(ts, tfMs) {
  return Math.floor(Number(ts) / tfMs) * tfMs;
}

/** Buy/sell side for one tick. Gold quote ticks use the bid tick rule. */
export function classifyTick(prev, tick, lastSide = null) {
  const flags = Number(tick?.flags) || 0;
  if (flags & TICK_FLAG_BUY) return 'buy';
  if (flags & TICK_FLAG_SELL) return 'sell';
  const bid = Number(tick?.bid ?? tick?.price);
  const prevBid = Number(prev?.bid ?? prev?.price);
  if (!Number.isFinite(bid) || !Number.isFinite(prevBid)) return lastSide;
  if (bid > prevBid) return 'buy';
  if (bid < prevBid) return 'sell';
  return lastSide;
}

function emptyBar(timestamp) {
  return { timestamp, buy: 0, sell: 0, delta: 0, levels: [] };
}

function addToBar(bar, price, side, binSize) {
  if (side !== 'buy' && side !== 'sell') return;
  const levelPrice = roundBin(price, binSize);
  let level = bar.levels.find((row) => row.price === levelPrice);
  if (!level) {
    level = { price: levelPrice, buy: 0, sell: 0, delta: 0 };
    bar.levels.push(level);
    bar.levels.sort((a, b) => b.price - a.price);
  }
  level[side] += 1;
  level.delta = level.buy - level.sell;
  bar[side] += 1;
  bar.delta = bar.buy - bar.sell;
}

export function aggregateFootprint(ticks, { tfMs, binSize }) {
  const bars = [];
  let prev = null;
  let lastSide = null;
  for (const tick of ticks || []) {
    const ts = Number(tick.ts);
    const bid = Number(tick.bid ?? tick.price);
    if (!Number.isFinite(ts) || !Number.isFinite(bid)) continue;
    const side = classifyTick(prev, { ...tick, bid }, lastSide);
    prev = { bid };
    if (!side) continue;
    lastSide = side;
    const timestamp = barOpen(ts, tfMs);
    let bar = bars[bars.length - 1];
    if (!bar || bar.timestamp !== timestamp) {
      bar = emptyBar(timestamp);
      bars.push(bar);
    }
    addToBar(bar, bid, side, binSize);
    bar.lastBid = bid;
    bar.lastSide = side;
  }
  return bars;
}

export function applyLiveTick(bars, tick, { tfMs, binSize }) {
  const next = (bars || []).map((bar) => ({
    ...bar,
    levels: bar.levels.map((level) => ({ ...level })),
  }));
  const ts = Number(tick?.ts);
  const bid = Number(tick?.bid ?? tick?.price);
  if (!Number.isFinite(ts) || !Number.isFinite(bid)) return next;
  const timestamp = barOpen(ts, tfMs);
  let bar = next[next.length - 1];
  const prevBid = bar?.lastBid;
  const prev = prevBid != null ? { bid: prevBid } : null;
  const side = classifyTick(prev, { ...tick, bid }, bar?.lastSide || null);
  if (!bar || bar.timestamp !== timestamp) {
    bar = emptyBar(timestamp);
    next.push(bar);
  }
  if (side) {
    addToBar(bar, bid, side, binSize);
    bar.lastSide = side;
  }
  bar.lastBid = bid;
  return next;
}

export async function fetchFootprint(symbolId, tfId, { count = 60, beforeTs = null } = {}) {
  const sym = chartSymbol(symbolId);
  if (sym.provider !== 'relay') return [];
  const tf = timeframe(tfId);
  const q = new URLSearchParams({
    symbol: sym.id,
    tf: tf.id,
    count: String(count),
  });
  if (beforeTs != null) q.set('beforeTs', String(beforeTs));
  const res = await fetch(`${chartRelayHttpBase()}/v1/footprint?${q.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Footprint request failed (${res.status})`);
  }
  const body = await res.json();
  return Array.isArray(body?.bars) ? body.bars : [];
}
