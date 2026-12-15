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
