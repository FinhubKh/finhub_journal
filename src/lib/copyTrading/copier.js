/**
 * Pure multi-account copy-trading math, safety guardrails, and payload builders.
 * Zero React or browser globals — 100% deterministic and unit-tested.
 */

export const LOT_MODES = Object.freeze([
  { id: 'multiplier', label: 'Multiplier' },
  { id: 'fixed', label: 'Fixed lot' },
  { id: 'equity_ratio', label: 'Equity ratio' },
]);

export const DEFAULT_COPY_RULE = Object.freeze({
  lotMode: 'multiplier',
  multiplier: 1,
  fixedLot: 0.01,
  maxLot: 5,
  copySlTp: true,
  invertSide: false,
  maxSlippagePips: 0,
  skipBelowMin: false,
});

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function roundDecimals(v, decimals = 6) {
  const factor = 10 ** decimals;
  return Math.round(v * factor) / factor;
}

function stepDecimals(step) {
  const s = String(step);
  const idx = s.indexOf('.');
  return idx === -1 ? 0 : Math.min(6, s.length - idx - 1);
}

/** Detect cent/micro currency denominators (USC, CENT, etc.) so equity ratios stay USD-normalized. */
export function isCentCurrency(currency) {
  const c = String(currency || '').trim().toUpperCase();
  return c === 'USC' || c === 'CENT' || c === 'USX' || c === 'EURC' || c === 'GBPC';
}

/** Normalize account equity (or balance fallback) into standard currency units for ratio math. */
export function normalizedEquityBasis(account) {
  if (!account) return null;
  const raw = num(account.equity) > 0 ? num(account.equity) : num(account.balance);
  if (raw <= 0) return null;
  return isCentCurrency(account.currency) ? raw / 100 : raw;
}

function normSymbolUpper(spec, symbol) {
  const raw = String(symbol || spec?.broker_symbol || spec?.requested_symbol || spec?.symbol || '').trim();
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Derive pip size in price units from MT5 symbol spec.
 * - Gold/Metals (XAU*, GOLD*, XPT*, XPD*) -> 0.10 (even on 3-digit 0.001 quotes like XAUUSDm)
 * - Silver (XAG*, SILVER*)                -> 0.01
 * - Crypto / Indices (BTC*, US30*, NAS100)-> 1.0
 * - 5-digit FX (0.00001 point)            -> 0.0001
 * - 3-digit JPY (0.001 point)             -> 0.01
 * - 2-digit / 0-digit fallback            -> 0.10 / 1
 */
export function pipSizeForSpec(spec, symbol = '') {
  const sym = normSymbolUpper(spec, symbol);
  if (/^(XAU|GOLD|XPT|XPD)/.test(sym)) return 0.1;
  if (/^(XAG|SILVER)/.test(sym)) return 0.01;
  if (/^(BTC|ETH|US30|US100|NAS100|USTEC|US500|SPX|DE40|GER40|UK100|JP225|HK50)/.test(sym)) return 1;

  const digits = Number(spec?.digits);
  const point = num(spec?.point);
  if (Number.isFinite(digits) && point > 0) {
    if (digits === 5 || digits === 3 || digits === 2) return roundDecimals(point * 10, 6);
    return roundDecimals(point, 6);
  }
  if (point > 0) return roundDecimals(point * 10, 6);
  return 0.1;
}

/** Floor volume conservatively to broker volume_step and clamp within [min, max]. */
export function snapVolumeDown(raw, { volumeMin = 0.01, volumeMax = 100, volumeStep = 0.01 } = {}) {
  const min = num(volumeMin, 0.01) > 0 ? num(volumeMin, 0.01) : 0.01;
  const max = num(volumeMax, 100) >= min ? num(volumeMax, 100) : Math.max(min, 100);
  const step = num(volumeStep, 0.01) > 0 ? num(volumeStep, 0.01) : 0.01;
  const dec = stepDecimals(step);

  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const capped = Math.min(raw, max);
  // Small epsilon avoids 0.099999999 / 0.01 flooring to 0.09.
  const steps = Math.floor((capped + 1e-12) / step);
  const snapped = roundDecimals(steps * step, dec);
  return snapped;
}

/**
 * Prevent self-copying (A -> A) or directed cycles (A -> B -> A, A -> B -> C -> A).
 */
export function detectCircularRoute(routes, masterAccountId, copierAccountId, editingRouteId = null) {
  const m = String(masterAccountId || '').trim();
  const c = String(copierAccountId || '').trim();
  if (!m || !c) return { valid: false, reason: 'Select both a Master account and a Copier account.' };
  if (m === c) return { valid: false, reason: 'Master and Copier cannot be the same account.' };

  // Build adjacency list from existing routes (excluding the route currently being edited).
  const adj = new Map();
  for (const r of routes || []) {
    if (!r || (editingRouteId && r.id === editingRouteId)) continue;
    if (r.masterAccountId === m && r.copierAccountId === c) {
      return { valid: false, reason: 'A copy route already exists for this Master and Copier pair.' };
    }
    if (!adj.has(r.masterAccountId)) adj.set(r.masterAccountId, []);
    adj.get(r.masterAccountId).push(r.copierAccountId);
  }

  // Adding m -> c creates a cycle iff m is reachable from c.
  const stack = [c];
  const visited = new Set();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === m) {
      return { valid: false, reason: 'This route would create a circular copy loop.' };
    }
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) || []) {
      stack.push(next);
    }
  }
  return { valid: true, reason: '' };
}

/**
 * Compute conservative copier order volume from Master volume + route rule + broker constraints.
 */
export function computeCopyVolume({
  masterVolume,
  rule = DEFAULT_COPY_RULE,
  masterAccount = null,
  copierAccount = null,
  masterSpec = null,
  copierSpec = null,
}) {
  const mVol = num(masterVolume);
  if (mVol <= 0) {
    return { volume: 0, rawVolume: 0, skipped: true, reason: 'Invalid master volume' };
  }

  const mode = rule?.lotMode || 'multiplier';
  let raw = mVol;

  if (mode === 'fixed') {
    raw = num(rule?.fixedLot, 0);
  } else if (mode === 'equity_ratio') {
    const mBasis = normalizedEquityBasis(masterAccount);
    const cBasis = normalizedEquityBasis(copierAccount);
    if (mBasis && cBasis) {
      raw = mVol * (cBasis / mBasis);
      // Adjust if broker contract sizes differ (e.g., standard 100 oz vs mini 10 oz gold).
      const mContract = num(masterSpec?.contract_size);
      const cContract = num(copierSpec?.contract_size);
      if (mContract > 0 && cContract > 0 && Math.abs(mContract - cContract) > 1e-6) {
        raw *= mContract / cContract;
      }
    } else {
      // Fallback to multiplier if equity snapshot isn't available yet.
      raw = mVol * Math.max(0.01, num(rule?.multiplier, 1));
    }
  } else {
    raw = mVol * num(rule?.multiplier, 1);
  }

  if (!Number.isFinite(raw) || raw <= 0) {
    return { volume: 0, rawVolume: 0, skipped: true, reason: 'Computed lot size is zero' };
  }

  const maxLotCap = num(rule?.maxLot);
  let clampedToMax = false;
  let capped = raw;
  if (maxLotCap > 0 && capped > maxLotCap) {
    capped = maxLotCap;
    clampedToMax = true;
  }

  const volMin = num(copierSpec?.volume_min, 0.01) > 0 ? num(copierSpec?.volume_min, 0.01) : 0.01;
  const volMax = num(copierSpec?.volume_max, 100) >= volMin ? num(copierSpec?.volume_max, 100) : Math.max(volMin, 100);
  const volStep = num(copierSpec?.volume_step, 0.01) > 0 ? num(copierSpec?.volume_step, 0.01) : 0.01;

  if (capped > volMax) {
    capped = volMax;
    clampedToMax = true;
  }

  const snapped = snapVolumeDown(capped, { volumeMin: volMin, volumeMax: volMax, volumeStep: volStep });

  if (snapped < volMin) {
    if (rule?.skipBelowMin) {
      return {
        volume: 0,
        rawVolume: roundDecimals(raw, 4),
        clampedToMax,
        clampedToMin: false,
        skipped: true,
        reason: `Computed lot (${roundDecimals(raw, 4)}) is below broker min (${volMin})`,
      };
    }
    return {
      volume: volMin,
      rawVolume: roundDecimals(raw, 4),
      clampedToMax,
      clampedToMin: true,
      skipped: false,
      reason: '',
    };
  }

  return {
    volume: snapped,
    rawVolume: roundDecimals(raw, 4),
    clampedToMax,
    clampedToMin: false,
    skipped: false,
    reason: '',
  };
}

/**
 * Guard against entering a copier market order after a sharp adverse price spike.
 */
export function checkSlippageGuard({
  side,
  orderType = 'market',
  masterPrice,
  copierQuote,
  maxSlippagePips,
  spec = null,
}) {
  const maxPips = num(maxSlippagePips);
  if (orderType !== 'market' || maxPips <= 0) {
    return { blocked: false, slippagePips: 0, reason: '' };
  }

  const mPrice = num(masterPrice);
  const cPrice = side === 'buy' ? num(copierQuote?.ask) : num(copierQuote?.bid);
  if (mPrice <= 0 || cPrice <= 0) {
    return { blocked: false, slippagePips: 0, reason: '' };
  }

  const pip = pipSizeForSpec(spec || copierQuote);
  // Adverse movement is positive: higher Ask for BUY, lower Bid for SELL.
  const adverseDelta = side === 'buy' ? (cPrice - mPrice) : (mPrice - cPrice);
  const slippagePips = roundDecimals(adverseDelta / pip, 2);

  if (slippagePips > maxPips) {
    return {
      blocked: true,
      slippagePips,
      reason: `Slippage ${slippagePips.toFixed(1)}p exceeds max ${maxPips}p`,
    };
  }
  return { blocked: false, slippagePips, reason: '' };
}

export function invertOrderSide(side) {
  return String(side || '').toLowerCase() === 'sell' ? 'buy' : 'sell';
}

export function invertOrderType(orderType) {
  const t = String(orderType || 'market').toLowerCase();
  if (t === 'buy_limit') return 'sell_limit';
  if (t === 'sell_limit') return 'buy_limit';
  if (t === 'buy_stop') return 'sell_stop';
  if (t === 'sell_stop') return 'buy_stop';
  return 'market';
}

/**
 * Build the MT5 copier order payload with deterministic idempotency key,
 * optional side inversion (with mirrored SL/TP distances), and SL/TP passthrough.
 */
export function buildCopierOrderPayload({
  masterPayload,
  masterResult = null,
  route,
  copierVolume,
  copierSpec = null,
}) {
  const invert = Boolean(route?.invertSide);
  const copySlTp = route?.copySlTp !== false;
  const masterSide = String(masterPayload.side || 'buy').toLowerCase();
  const side = invert ? invertOrderSide(masterSide) : masterSide;
  const orderType = invert
    ? invertOrderType(masterPayload.order_type || 'market')
    : String(masterPayload.order_type || 'market').toLowerCase();

  const refEntry = num(masterResult?.filled_price) || num(masterResult?.price) || num(masterPayload.price);
  const digits = Number.isFinite(Number(copierSpec?.digits)) ? Number(copierSpec.digits) : 5;

  let sl = copySlTp && num(masterPayload.sl) > 0 ? num(masterPayload.sl) : null;
  let tp = copySlTp && num(masterPayload.tp) > 0 ? num(masterPayload.tp) : null;

  if (invert && copySlTp && refEntry > 0) {
    // Mirror distances across entry so inverted order preserves the same risk/reward geometry.
    const slDist = sl != null ? Math.abs(refEntry - sl) : null;
    const tpDist = tp != null ? Math.abs(tp - refEntry) : null;
    if (side === 'buy') {
      sl = slDist ? roundDecimals(refEntry - slDist, digits) : null;
      tp = tpDist ? roundDecimals(refEntry + tpDist, digits) : null;
    } else {
      sl = slDist ? roundDecimals(refEntry + slDist, digits) : null;
      tp = tpDist ? roundDecimals(refEntry - tpDist, digits) : null;
    }
    if (sl != null && sl <= 0) sl = null;
    if (tp != null && tp <= 0) tp = null;
  }

  const baseKey = masterPayload.client_order_id || masterResult?.mt5_ticket || `${Date.now()}`;
  const clientOrderId = `copy-${String(route?.id || 'r').slice(0, 12)}-${String(baseKey).slice(0, 36)}`;

  return {
    client_order_id: clientOrderId,
    symbol: masterPayload.symbol,
    side,
    order_type: orderType,
    volume: copierVolume,
    ...(orderType !== 'market' && num(masterPayload.price) > 0 ? { price: num(masterPayload.price) } : {}),
    ...(sl != null ? { sl } : {}),
    ...(tp != null ? { tp } : {}),
    setup_tag: masterPayload.setup_tag ? `COPY:${masterPayload.setup_tag}`.slice(0, 40) : 'COPY',
  };
}

/**
 * Compute proportional partial-close volume on a copier position.
 * Returns `null` when a full close should be sent.
 */
export function computeCopierCloseVolume({
  masterCloseVolume,
  masterPositionVolume,
  copierPositionVolume,
  copierSpec = null,
}) {
  const cVol = num(copierPositionVolume);
  const mClose = num(masterCloseVolume);
  const mPos = num(masterPositionVolume);

  if (masterCloseVolume == null || mClose <= 0 || mPos <= 0 || cVol <= 0) {
    return null; // Full close
  }

  const ratio = mClose / mPos;
  if (ratio >= 0.999) return null; // Full close

  const volMin = num(copierSpec?.volume_min, 0.01) > 0 ? num(copierSpec?.volume_min, 0.01) : 0.01;
  const volStep = num(copierSpec?.volume_step, 0.01) > 0 ? num(copierSpec?.volume_step, 0.01) : 0.01;
  const raw = cVol * ratio;
  const snapped = snapVolumeDown(raw, { volumeMin: volMin, volumeMax: cVol, volumeStep: volStep });

  if (snapped < volMin || snapped >= cVol) return null; // Fallback to full close if too small to split
  return snapped;
}

/** Build one concise summary message for a parallel copy fan-out batch. */
export function summarizeCopyBatch(actionVerb, results) {
  const list = Array.isArray(results) ? results : [];
  if (list.length === 0) return null;
  const copied = list.filter((r) => r.status === 'copied').length;
  const skipped = list.filter((r) => r.status === 'skipped').length;
  const failed = list.filter((r) => r.status === 'failed').length;
  const total = list.length;

  const parts = [`${actionVerb} ${copied}/${total} copier${total === 1 ? '' : 's'}`];
  if (skipped > 0) parts.push(`${skipped} skipped`);
  if (failed > 0) parts.push(`${failed} failed`);

  let tone = 'success';
  if (copied === 0 && failed > 0) tone = 'error';
  else if (failed > 0 || skipped > 0) tone = 'warning';

  return { copied, skipped, failed, total, tone, message: parts.join(' · ') };
}
