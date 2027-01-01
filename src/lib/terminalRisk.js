/**
 * Deterministic position-sizing, risk/reward, symbol-matching, and news-shield helpers
 * for the Finhub Desk Live MT5 Trading Terminal.
 */

const SYMBOL_GROUPS = [
  ['XAUUSD', 'GOLD'],
  ['XAGUSD', 'SILVER'],
  ['NAS100', 'USTEC', 'US100', 'NDX100'],
  ['US30', 'DJ30', 'WS30'],
  ['US500', 'SPX500', 'SP500'],
  ['BTCUSD', 'BTCUSDT'],
  ['ETHUSD', 'ETHUSDT'],
];

const MAJOR_CCYS = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD'];
const USD_PREFIXES = ['XAU', 'XAG', 'GOLD', 'SILVER', 'NAS', 'USTEC', 'US100', 'US30', 'US500', 'SPX', 'BTC', 'ETH'];

function round(n, digits = 2) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

/** Normalize broker symbol by stripping punctuation and common lowercase/suffix tags. */
export function normalizeSymbolCore(symbol) {
  const raw = String(symbol || '').trim();
  if (!raw) return '';
  const stripped = raw
    .replace(/\.(?:raw|pro|ecn|std|cent|mini|micro|r|c|m)$/i, '')
    .replace(/(?:cash|pro|raw|ecn)$/i, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  // Trim single trailing broker suffix letter on 7-char FX/metal pairs (XAUUSDM -> XAUUSD, EURUSDC -> EURUSD)
  if (stripped.length === 7 && /[MC]$/.test(stripped) && !stripped.endsWith('USD')) {
    return stripped.slice(0, 6);
  }
  return stripped;
}

/** Whether a broker position/order symbol belongs to the currently viewed chart symbol. */
export function symbolMatchesChart(brokerSymbol, chartSymbolId) {
  const a = normalizeSymbolCore(brokerSymbol);
  const b = normalizeSymbolCore(chartSymbolId);
  if (!a || !b) return false;
  if (a === b || (Math.min(a.length, b.length) >= 6 && (a.startsWith(b) || b.startsWith(a)))) return true;
  for (const grp of SYMBOL_GROUPS) {
    const inA = grp.some((g) => a === g || a.startsWith(g));
    const inB = grp.some((g) => b === g || b.startsWith(g));
    if (inA && inB) return true;
  }
  return false;
}

/** Currencies affected by a chart symbol (for news blackout guard). */
export function currenciesForChartSymbol(symbol) {
  const clean = normalizeSymbolCore(symbol);
  if (!clean) return [];
  const out = new Set();
  for (const c of MAJOR_CCYS) {
    if (clean.includes(c)) out.add(c);
  }
  for (const p of USD_PREFIXES) {
    if (clean.startsWith(p)) {
      out.add('USD');
      break;
    }
  }
  return [...out];
}

/** Snap volume down to broker step (so risk-sized lots never exceed the chosen dollar risk). */
export function snapVolumeDown(rawLots, { volume_min = 0.01, volume_max = 100, volume_step = 0.01 } = {}) {
  const v = Number(rawLots);
  if (!Number.isFinite(v) || v <= 0) return 0;
  const step = volume_step > 0 ? volume_step : 0.01;
  const vmin = volume_min > 0 ? volume_min : step;
  const vmax = volume_max > 0 ? volume_max : 100;
  const steps = Math.floor((v + 1e-9) / step);
  const snapped = round(steps * step, 4);
  if (snapped < vmin) return round(vmin, 4);
  return round(Math.min(snapped, vmax), 4);
}

/**
 * Compute exact lot size, dollar risk, % equity risk, reward, and R:R from broker symbol specs.
 */
export function calcRiskPosition({
  equity = 0,
  riskMode = 'pct', // 'lots' | 'pct' | 'usd'
  riskValue = 1,
  fixedLots = 0.01,
  side = 'buy',
  entryPrice = 0,
  slPrice = 0,
  tpPrice = 0,
  spec = null,
}) {
  const eq = Math.max(0, Number(equity) || 0);
  const entry = Number(entryPrice) || 0;
  const sl = Number(slPrice) || 0;
  const tp = Number(tpPrice) || 0;
  const point = Number(spec?.point) > 0 ? Number(spec.point) : 0.01;
  const tickSize = Number(spec?.tick_size) > 0 ? Number(spec.tick_size) : point;
  const tickValue = Number(spec?.tick_value) > 0 ? Number(spec.tick_value) : 1;
  const volMin = Number(spec?.volume_min) > 0 ? Number(spec.volume_min) : 0.01;
  const volMax = Number(spec?.volume_max) > 0 ? Number(spec.volume_max) : 100;
  const volStep = Number(spec?.volume_step) > 0 ? Number(spec.volume_step) : 0.01;

  const slValid = sl > 0 && entry > 0 && (side === 'buy' ? sl < entry : sl > entry);
  const tpValid = tp > 0 && entry > 0 && (side === 'buy' ? tp > entry : tp < entry);
  const slDist = slValid ? Math.abs(entry - sl) : 0;
  const tpDist = tpValid ? Math.abs(tp - entry) : 0;
  const lossPerLot = slDist > 0 ? (slDist / tickSize) * tickValue : 0;
  const rewardPerLot = tpDist > 0 ? (tpDist / tickSize) * tickValue : 0;

  let lots = 0;
  let warning = '';

  if (riskMode === 'lots') {
    const raw = Number(fixedLots) || 0;
    lots = raw > 0 ? snapVolumeDown(raw, { volume_min: volMin, volume_max: volMax, volume_step: volStep }) : 0;
    if (sl > 0 && !slValid) warning = side === 'buy' ? 'Stop Loss must be below entry for Buy' : 'Stop Loss must be above entry for Sell';
    else if (tp > 0 && !tpValid) warning = side === 'buy' ? 'Take Profit must be above entry for Buy' : 'Take Profit must be below entry for Sell';
  } else {
    const targetUsd = riskMode === 'pct' ? (eq * Math.max(0, Number(riskValue) || 0)) / 100 : Math.max(0, Number(riskValue) || 0);
    if (!slValid) {
      warning = sl > 0
        ? (side === 'buy' ? 'Stop Loss must be below entry for Buy' : 'Stop Loss must be above entry for Sell')
        : 'Set a Stop Loss price to auto-calculate lot size';
    } else if (lossPerLot <= 0 || targetUsd <= 0) {
      warning = 'Enter a positive risk amount and valid equity';
    } else {
      const rawLots = targetUsd / lossPerLot;
      if (rawLots < volMin) {
        lots = round(volMin, 4);
        warning = `Minimum broker lot (${volMin}) exceeds target risk of $${round(targetUsd)}`;
      } else {
        lots = snapVolumeDown(rawLots, { volume_min: volMin, volume_max: volMax, volume_step: volStep });
      }
    }
  }

  const riskUsd = lots > 0 && lossPerLot > 0 ? round(lots * lossPerLot, 2) : null;
  const riskPct = riskUsd != null && eq > 0 ? round((riskUsd / eq) * 100, 2) : null;
  const rewardUsd = lots > 0 && rewardPerLot > 0 ? round(lots * rewardPerLot, 2) : null;
  const rr = slDist > 0 && tpDist > 0 ? round(tpDist / slDist, 2) : null;

  return {
    lots,
    riskUsd,
    riskPct,
    rewardUsd,
    rr,
    slPoints: slDist > 0 ? Math.round(slDist / point) : null,
    tpPoints: tpDist > 0 ? Math.round(tpDist / point) : null,
    slValid,
    tpValid,
    warning,
  };
}

/** Snap an arbitrary chart Y-value cleanly to broker tick_size / point precision. */
export function snapPriceToSpec(rawPrice, spec = null, fallbackDigits = 2) {
  const n = Number(rawPrice);
  const digits = Math.max(0, Math.min(6, Number.isFinite(Number(spec?.digits)) ? Number(spec.digits) : fallbackDigits));
  const step = Number(spec?.tick_size) > 0
    ? Number(spec.tick_size)
    : Number(spec?.point) > 0
      ? Number(spec.point)
      : 10 ** -digits;
  if (!Number.isFinite(n) || n <= 0) {
    return { value: 0, text: '', digits, step };
  }
  const snapped = round(Math.round(n / step) * step, digits);
  const safe = snapped > 0 ? snapped : round(step, digits);
  return {
    value: safe,
    text: safe.toFixed(digits),
    digits,
    step,
  };
}

/** Estimate signed P&L in account currency at a target price level for a trade. */
export function estimateLevelPnl({
  side = 'buy',
  entryPrice = 0,
  targetPrice = 0,
  lots = 0,
  spec = null,
  valuePerUnit = 0,
}) {
  const entry = Number(entryPrice);
  const target = Number(targetPrice);
  if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(target) || target <= 0) return null;
  const dir = side === 'sell' ? -1 : 1;
  const diff = (target - entry) * dir;
  let perUnit = Number(valuePerUnit);
  if (!Number.isFinite(perUnit) || perUnit <= 0) {
    const vol = Number(lots);
    const point = Number(spec?.point) > 0 ? Number(spec.point) : 0;
    const tickSize = Number(spec?.tick_size) > 0 ? Number(spec.tick_size) : point;
    const tickValue = Number(spec?.tick_value) > 0 ? Number(spec.tick_value) : 0;
    if (vol > 0 && tickSize > 0 && tickValue > 0) {
      perUnit = (tickValue / tickSize) * vol;
    }
  }
  if (!Number.isFinite(perUnit) || perUnit <= 0) return null;
  return round(diff * perUnit, 2);
}

/** Infer account-currency P&L per 1.0 price move for an open MT5 position. */
export function inferPositionValuePerUnit(pos, spec = null) {
  const vol = Number(pos?.volume);
  const point = Number(spec?.point) > 0 ? Number(spec.point) : 0;
  const tickSize = Number(spec?.tick_size) > 0 ? Number(spec.tick_size) : point;
  const tickValue = Number(spec?.tick_value) > 0 ? Number(spec.tick_value) : 0;
  if (vol > 0 && tickSize > 0 && tickValue > 0) {
    return (tickValue / tickSize) * vol;
  }
  const open = Number(pos?.price_open);
  const cur = Number(pos?.price_current);
  const profit = Number(pos?.profit);
  const dir = pos?.side === 'sell' ? -1 : 1;
  const delta = (cur - open) * dir;
  if (Number.isFinite(delta) && Math.abs(delta) > 1e-6 && Number.isFinite(profit) && profit !== 0) {
    const inferred = profit / delta;
    if (Number.isFinite(inferred) && inferred > 0) return inferred;
  }
  return 0;
}

/** Compute visible default SL and TP bracket prices around an entry for 1-click chart setup. */
export function defaultBracketPrices({
  side = 'buy',
  entryPrice = 0,
  spec = null,
  fallbackDigits = 2,
  visibleSpan = 0,
  topPrice = 0,
  bottomPrice = 0,
}) {
  const entry = Number(entryPrice);
  if (!Number.isFinite(entry) || entry <= 0) return null;
  const { digits, step } = snapPriceToSpec(entry, spec, fallbackDigits);
  const hi = Number(topPrice);
  const lo = Number(bottomPrice);
  const span = Number.isFinite(hi) && Number.isFinite(lo) && hi > lo ? (hi - lo) : Number(visibleSpan);
  const minDist = Math.max(step * 25, entry * 0.001);
  const baseDist = Number.isFinite(span) && span > 0
    ? Math.max(minDist, Math.min(span * 0.14, entry * 0.05))
    : Math.max(minDist, entry * 0.0025);
  const dir = side === 'sell' ? -1 : 1;
  let slRaw = entry - dir * baseDist;
  let tpRaw = entry + dir * baseDist * 2;

  // Keep both SL and TP comfortably inside the visible chart viewport so neither spawns off-screen
  if (Number.isFinite(hi) && Number.isFinite(lo) && hi > lo) {
    const padTop = (hi - lo) * 0.10;
    const padBot = (hi - lo) * 0.10;
    const maxVis = hi - padTop;
    const minVis = lo + padBot;
    if (side === 'buy') {
      if (tpRaw > maxVis && maxVis > entry + step * 5) tpRaw = maxVis;
      if (slRaw < minVis && minVis < entry - step * 5) slRaw = minVis;
    } else {
      if (tpRaw < minVis && minVis < entry - step * 5) tpRaw = minVis;
      if (slRaw > maxVis && maxVis > entry + step * 5) slRaw = maxVis;
    }
  }

  const sl = snapPriceToSpec(Math.max(step, slRaw), spec, digits);
  const tp = snapPriceToSpec(Math.max(step, tpRaw), spec, digits);
  return {
    sl: sl.value,
    tp: tp.value,
    slText: sl.text,
    tpText: tp.text,
  };
}

/**
 * Validate a Stop Loss or Take Profit level for an already-open MT5 position.
 * MT5 validates stops against the current market price (allowing trailing SL into profit).
 */
export function validateLiveStopLevel({ side = 'buy', kind = 'sl', targetPrice = 0, currentPrice = 0, digits = 2 }) {
  const target = Number(targetPrice);
  const cur = Number(currentPrice);
  if (!Number.isFinite(target) || target <= 0) {
    return { ok: false, error: 'Price must be greater than 0' };
  }
  if (!Number.isFinite(cur) || cur <= 0) {
    return { ok: true, error: '' };
  }
  const curStr = cur.toFixed(Math.max(0, Math.min(6, digits)));
  if (kind === 'sl') {
    if (side === 'buy' && target >= cur) {
      return { ok: false, error: `Buy Stop Loss must be below current price (${curStr})` };
    }
    if (side === 'sell' && target <= cur) {
      return { ok: false, error: `Sell Stop Loss must be above current price (${curStr})` };
    }
  } else if (kind === 'tp') {
    if (side === 'buy' && target <= cur) {
      return { ok: false, error: `Buy Take Profit must be above current price (${curStr})` };
    }
    if (side === 'sell' && target >= cur) {
      return { ok: false, error: `Sell Take Profit must be below current price (${curStr})` };
    }
  }
  return { ok: true, error: '' };
}

export const RISK_GUARD_STORAGE_KEY = 'fh.deskRiskGuard';

export const DEFAULT_RISK_GUARD = Object.freeze({
  maxLot: 0,
  dailyLossUsd: 0,
  stopAfterLosses: 0,
});

function nonNeg(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Normalize saved desk risk-guard limits. 0 means the rule is off. */
export function normalizeRiskGuard(raw = {}) {
  return {
    maxLot: nonNeg(raw.maxLot),
    dailyLossUsd: nonNeg(raw.dailyLossUsd),
    stopAfterLosses: Math.floor(nonNeg(raw.stopAfterLosses)),
  };
}

/** Losing-streak count from the pre-session brief (`current_streak`) or the older `{ kind, count }` shape. */
export function lossStreakFromBrief(brief) {
  const streak = brief?.current_streak || brief?.streak || null;
  if (!streak) return 0;
  const kind = String(streak.type || streak.kind || '').toLowerCase();
  if (kind !== 'loss') return 0;
  return Math.max(0, Number(streak.count) || 0);
}

/**
 * Block a new terminal order when a desk risk rule is on and already breached.
 * Returns an empty string when the order may go out.
 */
export function evaluateDeskRiskGuard({
  lots = 0,
  todayPnl = 0,
  lossStreak = 0,
  rules = DEFAULT_RISK_GUARD,
} = {}) {
  const guard = normalizeRiskGuard(rules);
  const volume = Number(lots) || 0;
  const pnl = Number(todayPnl) || 0;
  const streak = Math.max(0, Number(lossStreak) || 0);
  if (guard.maxLot > 0 && volume > guard.maxLot + 1e-9) {
    return `Max lot is ${guard.maxLot}`;
  }
  if (guard.dailyLossUsd > 0 && pnl <= -guard.dailyLossUsd) {
    return `Daily loss limit hit (−$${guard.dailyLossUsd})`;
  }
  if (guard.stopAfterLosses > 0 && streak >= guard.stopAfterLosses) {
    return `Stopped after ${guard.stopAfterLosses} losses in a row`;
  }
  return '';
}

/** Check Pre-Session brief for any active (±15m) or imminent (next 30m) high-impact news matching the chart symbol. */
export function findNewsGuard(brief, symbolId, nowMs = Date.now()) {
  const list = Array.isArray(brief?.news_blackouts) ? brief.news_blackouts : [];
  if (!list.length) return null;
  const ccys = currenciesForChartSymbol(symbolId);
  if (!ccys.length) return null;

  for (const ev of list) {
    const ccy = String(ev?.currency || '').toUpperCase();
    if (!ccys.includes(ccy)) continue;
    const ms = Date.parse(ev.starts_at);
    if (!Number.isFinite(ms)) continue;
    const diffMin = (ms - nowMs) / 60_000;
    if (Math.abs(diffMin) <= 15) {
      return { level: 'active', currency: ccy, title: ev.title, window: ev.blackout_window, diffMin: Math.round(diffMin) };
    }
    if (diffMin > 15 && diffMin <= 30) {
      return { level: 'soon', currency: ccy, title: ev.title, window: ev.blackout_window, diffMin: Math.round(diffMin) };
    }
  }
  return null;
}
