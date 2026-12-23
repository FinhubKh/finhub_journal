/**
 * Realistic live-market tick-by-tick candle path generator for Manual Replay.
 * Builds smooth, organic intrabar price ticks from real lower-timeframe sub-candles
 * (when available) or a deterministic Brownian-bridge OHLC path, guaranteeing exact
 * historical Open, High, Low, Close, and Volume on candle close.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundPrice(val, digits = 2) {
  const p = 10 ** Math.max(0, Math.min(6, digits));
  return Math.round(val * p) / p;
}

function clamp(val, lo, hi) {
  return Math.min(hi, Math.max(lo, val));
}

/** Speed preset -> realistic tick density & tick interval for Live Tick mode. */
export function liveTickTimingForSpeed(speedId) {
  switch (String(speedId)) {
    case '0.5':
      return { ticksPerBar: 28, tickMs: 140 }; // ~3.9s / candle (slow-motion)
    case '1':
      return { ticksPerBar: 22, tickMs: 95 }; // ~2.1s / candle (natural live feel)
    case '2':
      return { ticksPerBar: 16, tickMs: 65 }; // ~1.04s / candle (active live session)
    case '5':
      return { ticksPerBar: 10, tickMs: 42 }; // ~0.42s / candle (brisk live flow)
    case '10':
      return { ticksPerBar: 5, tickMs: 36 }; // ~0.18s / candle (fast fluid)
    case '20':
      return { ticksPerBar: 1, tickMs: 50 }; // instant bar-by-bar at 20x
    default:
      return { ticksPerBar: 22, tickMs: 95 };
  }
}

/** Ordered lower-timeframe candidates for real intrabar sub-candle playback. */
export function subTimeframeCandidates(tfId) {
  switch (tfId) {
    case '5m':
      return ['1m'];
    case '15m':
      return ['1m', '5m'];
    case '30m':
      return ['5m', '15m'];
    case '1h':
      return ['5m', '15m'];
    case '4h':
      return ['15m', '1h'];
    case '1D':
      return ['1h', '4h'];
    case '1W':
      return ['4h', '1D'];
    default:
      return [];
  }
}

/** Build a smooth jittered price sequence passing through ordered `waypoints`. */
function buildWaypointedPrices(waypoints, totalTicks, lo, hi, rand, digits) {
  if (totalTicks <= 1) return [roundPrice(waypoints[waypoints.length - 1], digits)];
  const segCount = waypoints.length - 1;
  if (segCount <= 0) return [roundPrice(waypoints[0], digits)];

  // Allocate ticks proportionally to absolute price distance across segments (at least 1 per segment)
  const distances = [];
  let totalDist = 0;
  for (let i = 0; i < segCount; i += 1) {
    const d = Math.abs(waypoints[i + 1] - waypoints[i]);
    distances.push(d);
    totalDist += d;
  }

  const remaining = Math.max(segCount, totalTicks - 1);
  const segSteps = [];
  let assigned = 0;
  for (let i = 0; i < segCount; i += 1) {
    const share = totalDist > 0
      ? Math.max(1, Math.round((distances[i] / totalDist) * remaining))
      : Math.max(1, Math.round(remaining / segCount));
    segSteps.push(share);
    assigned += share;
  }
  // Adjust largest segment(s) so total equals `remaining`
  while (assigned > remaining) {
    let maxIdx = -1;
    for (let i = 0; i < segSteps.length; i += 1) {
      if (segSteps[i] > 1 && (maxIdx === -1 || segSteps[i] > segSteps[maxIdx])) maxIdx = i;
    }
    if (maxIdx === -1) break;
    segSteps[maxIdx] -= 1;
    assigned -= 1;
  }
  while (assigned < remaining) {
    let maxIdx = 0;
    for (let i = 1; i < distances.length; i += 1) {
      if (distances[i] > distances[maxIdx]) maxIdx = i;
    }
    segSteps[maxIdx] += 1;
    assigned += 1;
  }

  const prices = [roundPrice(clamp(waypoints[0], lo, hi), digits)];
  const fullRange = Math.max(0, hi - lo);

  for (let s = 0; s < segCount; s += 1) {
    const from = waypoints[s];
    const to = waypoints[s + 1];
    const steps = segSteps[s];
    const segRange = Math.abs(to - from);
    // Subtle organic market noise (zero at segment endpoints so exact extremes are always hit)
    const noiseAmp = Math.min(fullRange * 0.14, Math.max(segRange * 0.28, fullRange * 0.04));

    for (let k = 1; k <= steps; k += 1) {
      if (k === steps) {
        prices.push(roundPrice(clamp(to, lo, hi), digits));
      } else {
        const t = k / steps;
        // Brownian bridge envelope: 4*t*(1-t) peaks at midpoint and is 0 at endpoints
        const bridge = 4 * t * (1 - t);
        const linear = from + (to - from) * t;
        const jitter = (rand() - 0.5) * 2 * noiseAmp * bridge;
        prices.push(roundPrice(clamp(linear + jitter, lo, hi), digits));
      }
    }
  }

  return prices;
}

/**
 * Generate an ordered sequence of forming candle frames for `bar`.
 * - Uses real `subBars` (filtered to `[bar.timestamp, bar.timestamp + tfMs)`) when present.
 * - Falls back to a realistic seeded OHLC Brownian-bridge path otherwise.
 * - Guarantees the final frame matches `bar`'s exact `{ open, high, low, close, volume }`.
 */
export function generateCandleTicks(bar, { ticksPerBar = 20, digits = 2, subBars = null, tfMs = 0 } = {}) {
  if (!bar) return [];
  const count = Math.max(1, Math.floor(Number(ticksPerBar) || 1));

  if (count === 1) {
    return [
      {
        tickPrice: bar.close,
        prevPrice: bar.open,
        progress: 1,
        isFinalTick: true,
        bar: {
          timestamp: bar.timestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: Number(bar.volume) || 0,
        },
      },
    ];
  }

  const seed = (Math.floor(bar.timestamp / 1000) ^ Math.round(bar.close * 100)) >>> 0;
  const rand = mulberry32(seed || 1);

  // Extract matching real lower-timeframe sub-candles if available
  const matchingSubs = Array.isArray(subBars) && subBars.length && tfMs > 0
    ? subBars.filter((s) => s.timestamp >= bar.timestamp && s.timestamp < bar.timestamp + tfMs)
    : [];

  let waypoints;
  if (matchingSubs.length >= 2) {
    // True chronological intrabar path from real sub-candles
    waypoints = [bar.open];
    for (const sb of matchingSubs) {
      const bullSub = sb.close >= sb.open;
      const firstExt = clamp(bullSub ? sb.low : sb.high, bar.low, bar.high);
      const secondExt = clamp(bullSub ? sb.high : sb.low, bar.low, bar.high);
      waypoints.push(firstExt, secondExt, clamp(sb.close, bar.low, bar.high));
    }
    // Guarantee exact parent high/low are touched if minor broker rounding differed slightly
    if (!waypoints.includes(bar.high)) waypoints.splice(Math.max(1, waypoints.length - 2), 0, bar.high);
    if (!waypoints.includes(bar.low)) waypoints.splice(Math.max(1, waypoints.length - 2), 0, bar.low);
    waypoints.push(bar.close);
    // Keep waypoint list reasonable for requested tick count
    if (waypoints.length > count) {
      const sampled = [bar.open];
      const inner = waypoints.slice(1, -1);
      const slots = Math.max(2, count - 2);
      for (let i = 0; i < slots; i += 1) {
        const idx = Math.floor((i / slots) * inner.length);
        sampled.push(inner[idx]);
      }
      if (!sampled.includes(bar.high)) sampled[Math.floor(sampled.length / 2)] = bar.high;
      if (!sampled.includes(bar.low)) sampled[Math.max(1, Math.floor(sampled.length / 3))] = bar.low;
      sampled.push(bar.close);
      waypoints = sampled;
    }
  } else {
    // Organic 4-point (or 5-point fakeout) OHLC path
    const bullish = bar.close >= bar.open;
    const midRange = (bar.high + bar.low) / 2;
    const addFakeout = rand() < 0.28 && bar.high > bar.low;
    if (bullish) {
      waypoints = addFakeout
        ? [bar.open, clamp(bar.open + (bar.high - bar.open) * 0.35, bar.low, bar.high), bar.low, bar.high, bar.close]
        : [bar.open, bar.low, midRange, bar.high, bar.close];
    } else {
      waypoints = addFakeout
        ? [bar.open, clamp(bar.open - (bar.open - bar.low) * 0.35, bar.low, bar.high), bar.high, bar.low, bar.close]
        : [bar.open, bar.high, midRange, bar.low, bar.close];
    }
  }

  const prices = buildWaypointedPrices(waypoints, count, bar.low, bar.high, rand, digits);
  const totalVol = Number(bar.volume) || 0;
  const frames = [];

  let runHigh = bar.open;
  let runLow = bar.open;
  let prevPrice = bar.open;

  for (let i = 0; i < prices.length; i += 1) {
    const isFinal = i === prices.length - 1;
    const tickPrice = isFinal ? bar.close : prices[i];
    if (tickPrice > runHigh) runHigh = tickPrice;
    if (tickPrice < runLow) runLow = tickPrice;

    const progress = (i + 1) / prices.length;
    const forming = isFinal
      ? {
          timestamp: bar.timestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: totalVol,
        }
      : {
          timestamp: bar.timestamp,
          open: bar.open,
          high: runHigh,
          low: runLow,
          close: tickPrice,
          volume: Math.round(totalVol * progress),
        };

    frames.push({
      tickPrice,
      prevPrice,
      progress,
      isFinalTick: isFinal,
      bar: forming,
    });
    prevPrice = tickPrice;
  }

  return frames;
}
