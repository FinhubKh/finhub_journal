/**
 * Saving and restoring chart drawings. A layout is everything the user placed on one symbol's
 * chart: its drawings (KLineChart overlays) and its indicators. Drawings are stored by time and
 * price, so they show on every timeframe of the symbol.
 */

export const LAYOUT_VERSION = 1;
const STORAGE_PREFIX = 'finhub_chart_layout:';

/** The fields of an overlay worth saving; ids and runtime state are rebuilt on load. */
export function serializeOverlay(overlay) {
  const out = {
    name: overlay.name,
    points: (overlay.points || [])
      .filter((p) => Number.isFinite(p?.timestamp) && Number.isFinite(p?.value))
      .map((p) => ({ timestamp: p.timestamp, value: p.value })),
  };
  if (overlay.styles && Object.keys(overlay.styles).length) out.styles = overlay.styles;
  if (overlay.lock) out.lock = true;
  if (overlay.visible === false) out.visible = false;
  if (overlay.extendData != null && overlay.extendData !== '') out.extendData = overlay.extendData;
  return out;
}

/** KLineChart marks a finished overlay with this `currentStep`. */
export const OVERLAY_FINISHED = -1;

/** Saveable drawings: finished ones only, so a half-drawn line is never stored. */
export function serializeOverlays(overlays) {
  return (overlays || [])
    .filter((o) => o && o.currentStep === OVERLAY_FINISHED)
    .map(serializeOverlay)
    .filter((o) => o.points.length > 0);
}

export function serializeIndicators(indicators) {
  return (indicators || [])
    .filter((i) => i?.name && i.name !== 'VOL')
    .map((i) => ({ name: i.name, paneId: i.paneId === 'candle_pane' ? 'candle_pane' : 'new', calcParams: i.calcParams }));
}

/** Layout object for storage. */
export function buildLayout({ overlays, indicators }) {
  return {
    version: LAYOUT_VERSION,
    drawings: serializeOverlays(overlays),
    indicators: serializeIndicators(indicators),
  };
}

/** Stored value -> a safe layout (anything malformed is dropped, never thrown). */
export function normalizeLayout(raw) {
  const empty = { version: LAYOUT_VERSION, drawings: [], indicators: [] };
  if (!raw || typeof raw !== 'object') return empty;
  const drawings = Array.isArray(raw.drawings)
    ? raw.drawings.filter((d) => d && typeof d.name === 'string' && Array.isArray(d.points) && d.points.length > 0)
    : [];
  const indicators = Array.isArray(raw.indicators) ? raw.indicators.filter((i) => i && typeof i.name === 'string') : [];
  return { version: LAYOUT_VERSION, drawings, indicators };
}

export function layoutsEqual(a, b) {
  return JSON.stringify(normalizeLayout(a)) === JSON.stringify(normalizeLayout(b));
}

export function layoutStorageKey(userId, symbolId) {
  return `${STORAGE_PREFIX}${userId || 'anon'}:${symbolId}`;
}

export function readLocalLayout(storage, userId, symbolId) {
  try {
    const text = storage?.getItem(layoutStorageKey(userId, symbolId));
    if (!text) return null;
    const parsed = JSON.parse(text);
    return { layout: normalizeLayout(parsed.layout), savedAt: Number(parsed.savedAt) || 0 };
  } catch {
    return null;
  }
}

export function writeLocalLayout(storage, userId, symbolId, layout, now = Date.now()) {
  try {
    storage?.setItem(layoutStorageKey(userId, symbolId), JSON.stringify({ layout, savedAt: now }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Which copy wins on load: the server's or this browser's. The newer save wins; a copy that
 * exists beats one that does not.
 */
export function pickLayout(local, remote) {
  if (!local && !remote) return { layout: normalizeLayout(null), source: 'none' };
  if (!remote) return { layout: local.layout, source: 'local' };
  if (!local) return { layout: normalizeLayout(remote.layout), source: 'remote' };
  return remote.savedAt >= local.savedAt
    ? { layout: normalizeLayout(remote.layout), source: 'remote' }
    : { layout: local.layout, source: 'local' };
}

/** Most drawings one user may keep, across all symbols. */
export const MAX_DRAWINGS_PER_USER = 20;

/** Drawings stored in this browser for the user's other symbols. */
export function countStoredDrawings(storage, userId, exceptSymbol) {
  const prefix = `${STORAGE_PREFIX}${userId || 'anon'}:`;
  let total = 0;
  try {
    for (let i = 0; i < (storage?.length ?? 0); i += 1) {
      const key = storage.key(i);
      if (!key || !key.startsWith(prefix) || key === layoutStorageKey(userId, exceptSymbol)) continue;
      total += normalizeLayout(JSON.parse(storage.getItem(key)).layout).drawings.length;
    }
  } catch {
    /* unreadable storage: count what we have */
  }
  return total;
}

/** Other symbols in this browser that have at least one saved drawing (what the plan's chart_layouts limit counts). */
export function countStoredLayouts(storage, userId, exceptSymbol) {
  const prefix = `${STORAGE_PREFIX}${userId || 'anon'}:`;
  let total = 0;
  try {
    for (let i = 0; i < (storage?.length ?? 0); i += 1) {
      const key = storage.key(i);
      if (!key || !key.startsWith(prefix) || key === layoutStorageKey(userId, exceptSymbol)) continue;
      if (normalizeLayout(JSON.parse(storage.getItem(key)).layout).drawings.length > 0) total += 1;
    }
  } catch {
    /* unreadable storage: count what we have */
  }
  return total;
}

/** Can the user add one more drawing, given how many are on this chart and stored elsewhere? */
export function canAddDrawing(currentCount, otherSymbolsCount) {
  return currentCount + otherSymbolsCount < MAX_DRAWINGS_PER_USER;
}
