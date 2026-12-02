const PREFIX = 'finhub:v2:chart-drawings:';

export function drawingsKey(symbolId, interval) {
  return `${PREFIX}${symbolId}:${interval}`;
}

/** Persistable fields only (no callbacks). */
export function serializeOverlay(overlay) {
  if (!overlay?.name || !Array.isArray(overlay.points) || overlay.points.length === 0) return null;
  return {
    id: overlay.id,
    name: overlay.name,
    groupId: overlay.groupId || 'drawings',
    points: overlay.points.map((p) => ({
      timestamp: p.timestamp,
      value: p.value,
      dataIndex: p.dataIndex,
    })),
    lock: Boolean(overlay.lock),
    visible: overlay.visible !== false,
    styles: overlay.styles || undefined,
    extendData: overlay.extendData,
  };
}

export function loadDrawings(symbolId, interval) {
  try {
    const raw = localStorage.getItem(drawingsKey(symbolId, interval));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(serializeOverlay).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveDrawings(symbolId, interval, overlays) {
  const payload = (overlays || []).map(serializeOverlay).filter(Boolean);
  try {
    localStorage.setItem(drawingsKey(symbolId, interval), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearDrawings(symbolId, interval) {
  try {
    localStorage.removeItem(drawingsKey(symbolId, interval));
  } catch {
    /* ignore */
  }
}
