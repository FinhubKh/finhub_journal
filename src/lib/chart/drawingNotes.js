/**
 * Pure helpers for universal note labels on chart drawings (POI, OB, FVG, BSL, etc.).
 * Kept free of KLineChart DOM imports so layout math is cleanly testable in Node.
 */

const DEFAULT_ACCENT = '#22a06b';

/** Extract normalized note text from a drawing's extendData. */
export function getDrawingNoteText(extendData) {
  if (typeof extendData === 'string') return extendData.trim();
  if (extendData && typeof extendData === 'object' && typeof extendData.note === 'string') {
    return extendData.note.trim();
  }
  return '';
}

function parseHexToRgb(color) {
  const m = String(color || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function isDarkColor(color) {
  const rgb = parseHexToRgb(color);
  if (!rgb) return true;
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 < 0.55;
}

/** Compute a clean label anchor for any drawing geometry (zones, lines, channels, fibs, brush, ranges). */
export function computeNoteAnchor(name, coordinates, bounding) {
  if (!Array.isArray(coordinates) || !coordinates.length) return null;
  const bw = Number(bounding?.width) || 0;
  const bh = Number(bounding?.height) || 0;
  const a = coordinates[0];
  const b = coordinates[1];
  const c = coordinates[2];

  if (name === 'rect') {
    if (!b) return null;
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const visL = bw > 40 ? Math.max(8, left) : left;
    const visR = bw > 40 ? Math.min(bw - 8, right) : right;
    const cx = visR > visL + 16 ? (visL + visR) / 2 : (left + right) / 2;
    return { x: cx, y: (a.y + b.y) / 2, align: 'center', baseline: 'middle' };
  }

  if (name === 'circle') {
    if (!b) return null;
    return { x: a.x, y: a.y, align: 'center', baseline: 'middle' };
  }

  if (name === 'ellipse') {
    if (!b) return null;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, align: 'center', baseline: 'middle' };
  }

  if (name === 'triangle') {
    if (c) {
      return {
        x: (a.x + b.x + c.x) / 3,
        y: (a.y + b.y + c.y) / 3,
        align: 'center',
        baseline: 'middle',
      };
    }
    if (!b) return null;
    const my = (a.y + b.y) / 2;
    return { x: (a.x + b.x) / 2, y: my < 32 ? my + 10 : my - 10, align: 'center', baseline: my < 32 ? 'top' : 'bottom' };
  }

  if (name === 'horizontalStraightLine') {
    const flipBelow = a.y < 28;
    const y = flipBelow ? a.y + 6 : a.y - 6;
    const baseline = flipBelow ? 'top' : 'bottom';
    if (bw > 120) {
      if (a.x < 64) return { x: 14, y, align: 'left', baseline };
      if (a.x > bw - 64) return { x: bw - 14, y, align: 'right', baseline };
    }
    return { x: a.x, y, align: 'center', baseline };
  }

  if (name === 'horizontalRayLine') {
    const flipBelow = a.y < 28;
    const y = flipBelow ? a.y + 6 : a.y - 6;
    const baseline = flipBelow ? 'top' : 'bottom';
    const goesLeft = Boolean(b && b.x < a.x);
    if (bw > 80) {
      const visL = goesLeft ? 14 : Math.max(14, a.x);
      const visR = goesLeft ? Math.min(bw - 14, a.x) : bw - 14;
      if (visR > visL + 24) {
        return { x: (visL + visR) / 2, y, align: 'center', baseline };
      }
    }
    return { x: b ? (a.x + b.x) / 2 : a.x, y, align: 'center', baseline };
  }

  if (name === 'horizontalSegment') {
    if (!b) return null;
    const flipBelow = a.y < 28;
    return {
      x: (a.x + b.x) / 2,
      y: flipBelow ? a.y + 6 : a.y - 6,
      align: 'center',
      baseline: flipBelow ? 'top' : 'bottom',
    };
  }

  if (name === 'priceLine') {
    const flipBelow = a.y < 28;
    const y = flipBelow ? a.y + 6 : a.y - 6;
    const baseline = flipBelow ? 'top' : 'bottom';
    if (bw > 120) {
      const visL = Math.max(14, a.x + 84);
      const visR = bw - 14;
      if (visR > visL + 40) return { x: (visL + visR) / 2, y, align: 'center', baseline };
      return { x: visR, y, align: 'right', baseline };
    }
    return { x: a.x + 70, y, align: 'left', baseline };
  }

  if (name === 'verticalStraightLine' || name === 'verticalRayLine' || name === 'verticalSegment') {
    const nearRight = bw > 0 && a.x > bw - 120;
    const y = name === 'verticalStraightLine'
      ? 14
      : Math.max(14, Math.min(a.y, b?.y ?? a.y) + 8);
    return { x: nearRight ? a.x - 8 : a.x + 8, y, align: nearRight ? 'right' : 'left', baseline: 'top' };
  }

  if (name === 'parallelStraightLine' || name === 'priceChannelLine') {
    if (!b) return null;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (c) {
      if (Math.abs(b.x - a.x) > 1) {
        const lineYAtC = a.y + ((b.y - a.y) / (b.x - a.x)) * (c.x - a.x);
        return { x: mx, y: my + (c.y - lineYAtC) / 2, align: 'center', baseline: 'middle' };
      }
      return { x: (a.x + c.x) / 2, y: my, align: 'center', baseline: 'middle' };
    }
    return { x: mx, y: my < 32 ? my + 10 : my - 10, align: 'center', baseline: my < 32 ? 'top' : 'bottom' };
  }

  if (name === 'fibonacciLine') {
    if (!b) return null;
    const topY = Math.min(a.y, b.y);
    const botY = Math.max(a.y, b.y);
    const flipBelow = topY < 32;
    return {
      x: (a.x + b.x) / 2,
      y: flipBelow ? botY + 10 : topY - 10,
      align: 'center',
      baseline: flipBelow ? 'top' : 'bottom',
    };
  }

  if (name === 'fibExtension') {
    if (!c) return null;
    const topY = Math.min(a.y, b.y, c.y);
    const flipBelow = topY < 32;
    return {
      x: c.x,
      y: flipBelow ? topY + 10 : topY - 18,
      align: 'left',
      baseline: flipBelow ? 'top' : 'bottom',
    };
  }

  if (name === 'brush') {
    if (coordinates.length < 2) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    for (const pt of coordinates) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
    }
    const flipBelow = minY < 32;
    return {
      x: (minX + maxX) / 2,
      y: flipBelow ? minY + 12 : minY - 8,
      align: 'center',
      baseline: flipBelow ? 'top' : 'bottom',
    };
  }

  if (name === 'priceRange') {
    if (!b) return null;
    const x = Math.min(a.x, b.x);
    const w = Math.max(60, Math.abs(b.x - a.x));
    const topY = Math.min(a.y, b.y);
    const flipBelow = topY < 32;
    return {
      x: x + w / 2,
      y: flipBelow ? Math.max(a.y, b.y) + 10 : topY - 8,
      align: 'center',
      baseline: flipBelow ? 'top' : 'bottom',
    };
  }

  if (name === 'dateRange') {
    if (!b) return null;
    const mid = bh > 0 ? bh / 2 : (a.y + b.y) / 2;
    return { x: (a.x + b.x) / 2, y: Math.max(24, mid - 26), align: 'center', baseline: 'middle' };
  }

  if (name === 'measure') {
    if (!b) return null;
    const topY = Math.min(a.y, b.y);
    const flipBelow = topY < 32;
    return {
      x: (a.x + b.x) / 2,
      y: flipBelow ? topY + 10 : topY - 8,
      align: 'center',
      baseline: flipBelow ? 'top' : 'bottom',
    };
  }

  // Default for segment, rayLine, straightLine, arrow, and any 2-point line
  if (b) {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const flipBelow = my < 32;
    return { x: mx, y: flipBelow ? my + 12 : my - 10, align: 'center', baseline: flipBelow ? 'top' : 'bottom' };
  }
  return { x: a.x, y: a.y < 28 ? a.y + 8 : a.y - 8, align: 'center', baseline: a.y < 28 ? 'top' : 'bottom' };
}

/** Build a clean, theme-aware note pill figure for any chart drawing. */
export function createDrawingNoteFigure(name, { coordinates, bounding, overlay, chart }) {
  const note = getDrawingNoteText(overlay?.extendData);
  if (!note) return null;
  const anchor = computeNoteAnchor(name, coordinates, bounding);
  if (!anchor) return null;

  const chartStyle = chart?.getStyles?.();
  const s = overlay?.styles;
  const accent = (
    s?.line?.color ||
    s?.rect?.borderColor ||
    s?.polygon?.borderColor ||
    s?.circle?.borderColor ||
    s?.text?.color ||
    chartStyle?.overlay?.line?.color ||
    DEFAULT_ACCENT
  );
  const surface = chartStyle?.crosshair?.horizontal?.text?.backgroundColor || '#161922';
  const dark = isDarkColor(surface);
  const bg = dark ? 'rgba(17, 20, 28, 0.88)' : 'rgba(255, 255, 255, 0.94)';
  const textColor = dark ? '#f3f4f6' : '#111827';
  const family = chartStyle?.overlay?.text?.family || 'Inter, system-ui, sans-serif';

  return {
    key: 'drawing_note',
    type: 'text',
    attrs: {
      x: anchor.x,
      y: anchor.y,
      text: note,
      align: anchor.align,
      baseline: anchor.baseline,
    },
    styles: {
      style: 'stroke_fill',
      color: textColor,
      size: 11.5,
      weight: 600,
      family,
      backgroundColor: bg,
      borderColor: accent,
      borderSize: 1,
      borderRadius: 4,
      paddingLeft: 7,
      paddingRight: 7,
      paddingTop: 3,
      paddingBottom: 3,
    },
  };
}
