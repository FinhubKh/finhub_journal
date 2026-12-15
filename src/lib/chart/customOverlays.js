import { registerOverlay } from 'klinecharts';
import { arrowHead, changeText, fmtPrice, riskReward, spanText, takeProfitPrice } from './overlayMath.js';

/** Extra drawing tools on top of KLineChart's built-ins. Call registerCustomOverlays() once. */

const UP = '#22a06b';
const DOWN = '#e5484d';
const ACCENT = '#7c3aed';
const FILL = (hex, a) => `${hex}${a}`;

const LINE = (coordinates, color) => ({ type: 'line', attrs: { coordinates }, styles: color ? { color } : undefined });
const TEXT = (x, y, text, extra = {}, styles = {}) => ({
  type: 'text',
  attrs: { x, y, text, align: 'left', baseline: 'middle', ...extra },
  styles: { color: '#fff', size: 12, backgroundColor: ACCENT, borderRadius: 3, paddingLeft: 5, paddingRight: 5, paddingTop: 3, paddingBottom: 3, style: 'fill', ...styles },
  ignoreEvent: true,
});
const RECT = (x, y, width, height, color) => ({
  type: 'rect',
  attrs: { x, y, width, height },
  styles: { style: 'fill', color, borderSize: 0 },
});

export const FIB_EXTENSION_LEVELS = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];

function positionFigures(side, { coordinates, overlay }) {
  if (coordinates.length < 2) return [];
  const [p0, p1] = coordinates;
  const [v0, v1] = [overlay.points[0]?.value, overlay.points[1]?.value];
  const color = side === 'long' ? UP : DOWN;
  const x = Math.min(p0.x, p1.x);
  const w = Math.max(110, Math.abs(p1.x - p0.x));
  const tpY = p0.y - 2 * (p1.y - p0.y);
  const tpPrice = takeProfitPrice(v0, v1);
  const stopFirst = RECT(x, Math.min(p0.y, p1.y), w, Math.abs(p1.y - p0.y), FILL(DOWN, '33'));
  const profit = RECT(x, Math.min(p0.y, tpY), w, Math.abs(tpY - p0.y), FILL(UP, '33'));
  const ok = side === 'long' ? v1 < v0 : v1 > v0;
  const rr = riskReward(v0, v1, tpPrice);
  const label = ok ? `${side === 'long' ? 'Long' : 'Short'}  R:R ${rr.toFixed(1)}` : 'Stop is on the wrong side';
  return [
    stopFirst,
    profit,
    LINE([{ x, y: p0.y }, { x: x + w, y: p0.y }], color),
    LINE([{ x, y: p1.y }, { x: x + w, y: p1.y }], DOWN),
    LINE([{ x, y: tpY }, { x: x + w, y: tpY }], UP),
    TEXT(x + 6, p0.y, label, {}, { backgroundColor: color }),
    TEXT(x + w - 4, p1.y, `Stop ${fmtPrice(v1)}`, { align: 'right' }, { backgroundColor: DOWN }),
    TEXT(x + w - 4, tpY, `Target ${fmtPrice(tpPrice)}`, { align: 'right' }, { backgroundColor: UP }),
  ];
}

export const CUSTOM_OVERLAYS = [
  {
    name: 'rect',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates }) => {
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      return [{
        type: 'rect',
        attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) },
        styles: { style: 'stroke_fill' },
      }];
    },
  },
  {
    name: 'circle',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates }) => {
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      return [{ type: 'circle', attrs: { x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y) }, styles: { style: 'stroke_fill' } }];
    },
  },
  {
    name: 'text',
    totalStep: 2,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates, overlay }) =>
      coordinates.length < 1 ? [] : [{ type: 'text', attrs: { x: coordinates[0].x, y: coordinates[0].y, text: String(overlay.extendData || 'Text'), align: 'left', baseline: 'bottom' }, styles: { backgroundColor: 'transparent', size: 14 } }],
  },
  {
    name: 'arrow',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates }) =>
      coordinates.length < 2
        ? []
        : [{ type: 'line', attrs: { coordinates: [coordinates[0], coordinates[1]] } }, { type: 'line', attrs: { coordinates: arrowHead(coordinates[0], coordinates[1]) } }],
  },
  {
    name: 'triangle',
    totalStep: 4,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates }) => [
      coordinates.length >= 3
        ? { type: 'polygon', attrs: { coordinates }, styles: { style: 'stroke_fill', color: FILL(ACCENT, '26') } }
        : { type: 'line', attrs: { coordinates } },
    ],
  },
  {
    name: 'ellipse',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates }) => {
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      const steps = 72;
      const ring = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = (i / steps) * Math.PI * 2;
        ring.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) });
      }
      return [{ type: 'polygon', attrs: { coordinates: ring }, styles: { style: 'stroke_fill', color: FILL(ACCENT, '1f') } }];
    },
  },
  {
    name: 'fibExtension',
    totalStep: 4,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay, bounding }) => {
      if (coordinates.length < 3) return [{ type: 'line', attrs: { coordinates } }];
      const [v0, v1, v2] = overlay.points.map((p) => p.value);
      const [c0, c1, c2] = coordinates;
      const figs = [{ type: 'line', attrs: { coordinates: [c0, c1, c2] }, styles: { style: 'dashed' } }];
      const x1 = c2.x;
      const x2 = bounding.width;
      for (const lvl of FIB_EXTENSION_LEVELS) {
        const value = v2 + (v1 - v0) * lvl;
        const y = c2.y + (c1.y - c0.y) * lvl;
        figs.push(LINE([{ x: x1, y }, { x: x2, y }]));
        figs.push(TEXT(x1, y - 8, `${lvl} (${fmtPrice(value)})`, {}, { color: ACCENT, backgroundColor: 'transparent' }));
      }
      return figs;
    },
  },
  {
    name: 'longPosition',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: (p) => positionFigures('long', p),
  },
  {
    name: 'shortPosition',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: (p) => positionFigures('short', p),
  },
  {
    name: 'priceRange',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const [v0, v1] = overlay.points.map((p) => p.value);
      const up = v1 >= v0;
      const x = Math.min(a.x, b.x);
      const w = Math.max(60, Math.abs(b.x - a.x));
      const mid = x + w / 2;
      return [
        RECT(x, Math.min(a.y, b.y), w, Math.abs(b.y - a.y), FILL(up ? UP : DOWN, '26')),
        LINE([{ x: mid, y: a.y }, { x: mid, y: b.y }], up ? UP : DOWN),
        LINE(arrowHead({ x: mid, y: a.y }, { x: mid, y: b.y }, 8), up ? UP : DOWN),
        TEXT(mid, (a.y + b.y) / 2, changeText(v0, v1), { align: 'center' }, { backgroundColor: up ? UP : DOWN }),
      ];
    },
  },
  {
    name: 'dateRange',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    createPointFigures: ({ coordinates, overlay, bounding }) => {
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const [t0, t1] = overlay.points.map((p) => p.timestamp);
      const x = Math.min(a.x, b.x);
      const w = Math.abs(b.x - a.x);
      const mid = bounding.height / 2;
      return [
        RECT(x, 0, w, bounding.height, FILL(ACCENT, '1f')),
        LINE([{ x: a.x, y: 0 }, { x: a.x, y: bounding.height }], ACCENT),
        LINE([{ x: b.x, y: 0 }, { x: b.x, y: bounding.height }], ACCENT),
        LINE([{ x: a.x, y: mid }, { x: b.x, y: mid }], ACCENT),
        TEXT(x + w / 2, mid, spanText(t0, t1), { align: 'center' }),
      ];
    },
  },
  {
    name: 'measure',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const [p0, p1] = overlay.points;
      const up = p1.value >= p0.value;
      const color = up ? UP : DOWN;
      const x = Math.min(a.x, b.x);
      const w = Math.abs(b.x - a.x);
      return [
        RECT(x, Math.min(a.y, b.y), w, Math.abs(b.y - a.y), FILL(color, '26')),
        LINE([a, b], color),
        LINE(arrowHead(a, b, 9), color),
        TEXT((a.x + b.x) / 2, Math.max(a.y, b.y) + 16, `${changeText(p0.value, p1.value)}  ${spanText(p0.timestamp, p1.timestamp)}`, { align: 'center' }, { backgroundColor: color }),
      ];
    },
  },
  {
    name: 'terminalPriceLine',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      if (!coordinates.length) return [];
      const y = coordinates[0].y;
      const meta = overlay.extendData || {};
      const color = meta.color || UP;
      const label = meta.label || '';
      const dashed = Boolean(meta.dashed);
      return [
        {
          type: 'line',
          attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] },
          styles: {
            color,
            size: dashed ? 1 : 1.5,
            style: dashed ? 'dashed' : 'solid',
            dashedValue: [4, 4],
          },
          ignoreEvent: true,
        },
        ...(label
          ? [
              {
                type: 'text',
                attrs: { x: bounding.width - 8, y, text: label, align: 'right', baseline: 'middle' },
                styles: {
                  color: '#ffffff',
                  size: 11,
                  backgroundColor: color,
                  borderRadius: 4,
                  paddingLeft: 6,
                  paddingRight: 6,
                  paddingTop: 2,
                  paddingBottom: 2,
                  style: 'fill',
                },
                ignoreEvent: true,
              },
            ]
          : []),
      ];
    },
  },
];

let registered = false;
export function registerCustomOverlays() {
  if (registered) return;
  registered = true;
  for (const o of CUSTOM_OVERLAYS) registerOverlay(o);
}
