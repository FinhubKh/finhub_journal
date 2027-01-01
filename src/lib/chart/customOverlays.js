import { getOverlayClass, registerOverlay, utils } from 'klinecharts';
import { arrowHead, changeText, fmtPrice, riskReward, spanText, takeProfitPrice } from './overlayMath.js';
import { createDrawingNoteFigure, getDrawingNoteText } from './drawingNotes.js';
import { estimateLevelPnl } from '../terminalRisk.js';
import {
  fibLevelY,
  fibRetracementLevels,
  fibSpanX,
} from './fibRetracement.js';

/** Extra drawing tools on top of KLineChart's built-ins. Call registerCustomOverlays() once. */

const UP = '#22a06b';
const DOWN = '#e5484d';
const WARN = '#d97706';
const ACCENT = '#7c3aed';
const FILL = (hex, a) => `${hex}${a}`;

function measureText(text, size = 11, weight = 600) {
  const s = String(text || '');
  if (!s) return 0;
  if (typeof document !== 'undefined' && typeof utils?.calcTextWidth === 'function') {
    try {
      return utils.calcTextWidth(s, size, weight);
    } catch {
      /* fallback below */
    }
  }
  return Math.round(s.length * size * 0.62);
}

function fmtSignedMoney(val, prefix = '$') {
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  const sign = n >= 0 ? '+' : '-';
  return `${sign}${prefix}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtTermPrice(val, digits = 2) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '';
  return n.toFixed(Math.max(0, Math.min(6, digits)));
}

function buildTerminalLabel(price, meta) {
  const kind = meta.kind || '';
  const digits = Number.isFinite(Number(meta.digits)) ? Number(meta.digits) : 2;
  const priceStr = fmtTermPrice(price, digits);
  const ccy = meta.currencyPrefix || '$';
  const side = meta.side === 'sell' ? 'sell' : 'buy';
  const entry = Number(meta.entryPrice) || 0;
  const current = Number(meta.currentPrice) || 0;
  const refCur = current > 0 ? current : entry;

  if (kind === 'draft_sl' || kind === 'draft_tp') {
    const isSl = kind === 'draft_sl';
    const invalid = entry > 0 && (
      isSl
        ? (side === 'buy' ? price >= entry : price <= entry)
        : (side === 'buy' ? price <= entry : price >= entry)
    );
    if (invalid) {
      return {
        text: `⇅ ${isSl ? 'SL' : 'TP'} · Invalid side`,
        color: WARN,
      };
    }
    const est = estimateLevelPnl({
      side,
      entryPrice: entry,
      targetPrice: price,
      lots: meta.lots,
      valuePerUnit: meta.valuePerUnit,
    });
    const parts = [`⇅ ${isSl ? 'SL' : 'TP'}`];
    if (est != null) parts.push(fmtSignedMoney(est, ccy));
    else if (priceStr) parts.push(priceStr);
    if (!isSl && Number(meta.slPrice) > 0 && entry > 0) {
      const slDist = Math.abs(entry - Number(meta.slPrice));
      const tpDist = Math.abs(price - entry);
      if (slDist > 0 && tpDist > 0) {
        parts.push(`1:${(tpDist / slDist).toFixed(1)}`);
      }
    }
    return { text: parts.join(' · '), color: meta.color || (isSl ? DOWN : UP) };
  }

  if (kind === 'draft_entry') {
    const prefix = meta.prefix || 'LIMIT';
    return {
      text: `⇅ ${prefix}${priceStr ? ` · ${priceStr}` : ''}`,
      color: meta.color || WARN,
    };
  }

  if (kind === 'pos_sl' || kind === 'pos_tp') {
    const isSl = kind === 'pos_sl';
    const invalid = refCur > 0 && (
      isSl
        ? (side === 'buy' ? price >= refCur : price <= refCur)
        : (side === 'buy' ? price <= refCur : price >= refCur)
    );
    if (invalid) {
      return {
        text: `⇅ ${isSl ? 'SL' : 'TP'} · Invalid vs market`,
        color: WARN,
      };
    }
    const est = estimateLevelPnl({
      side,
      entryPrice: entry,
      targetPrice: price,
      lots: meta.lots,
      valuePerUnit: meta.valuePerUnit,
    });
    const parts = [`⇅ ${isSl ? 'SL' : 'TP'}`];
    if (est != null) parts.push(fmtSignedMoney(est, ccy));
    else if (priceStr) parts.push(priceStr);
    return { text: parts.join(' · '), color: meta.color || (isSl ? DOWN : UP) };
  }

  return {
    text: meta.label || '',
    color: meta.color || UP,
  };
}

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

function appendNoteFigure(name, params, figs) {
  const noteFig = createDrawingNoteFigure(name, params);
  if (noteFig) figs.push(noteFig);
  return figs;
}

export const FIB_EXTENSION_LEVELS = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];

function fibRetracementFigures(params) {
  const { coordinates, overlay, chart } = params;
  if (coordinates.length < 2) {
    return coordinates.length ? [{ type: 'line', attrs: { coordinates } }] : [];
  }
  const [c0, c1] = coordinates;
  const v0 = overlay.points[0]?.value;
  const v1 = overlay.points[1]?.value;
  if (!Number.isFinite(v0) || !Number.isFinite(v1)) return [];
  const decimals = chart?.getSymbol?.()?.pricePrecision ?? 2;
  const { left, right } = fibSpanX(c0.x, c1.x);
  const rows = fibRetracementLevels(v0, v1).map((row) => ({
    ...row,
    y: fibLevelY(c0.y, c1.y, row.level),
  }));
  const figs = [];
  for (let i = 0; i < rows.length - 1; i += 1) {
    const a = rows[i];
    const b = rows[i + 1];
    figs.push(RECT(left, Math.min(a.y, b.y), Math.max(1, right - left), Math.abs(b.y - a.y), `${a.color}22`));
  }
  figs.push({
    type: 'line',
    attrs: { coordinates: [c0, c1] },
    styles: { style: 'dashed', color: '#787b86', size: 1 },
  });
  for (const row of rows) {
    figs.push(LINE([{ x: left, y: row.y }, { x: right, y: row.y }], row.color));
    figs.push(TEXT(
      right + 6,
      row.y - 2,
      `${row.level} (${fmtPrice(row.price, decimals)})`,
      { align: 'left', baseline: 'bottom' },
      { color: row.color, backgroundColor: 'transparent', size: 11, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0 },
    ));
  }
  return figs;
}

function positionFigures(side, { coordinates, overlay }) {
  if (coordinates.length < 2) return [];
  const [p0, p1, p2] = coordinates;
  const v0 = overlay.points[0]?.value;
  const v1 = overlay.points[1]?.value;
  const hasCustomTp = coordinates.length >= 3 && Number.isFinite(overlay.points[2]?.value);
  const color = side === 'long' ? UP : DOWN;
  const xs = hasCustomTp ? [p0.x, p1.x, p2.x] : [p0.x, p1.x];
  const x = Math.min(...xs);
  const w = Math.max(110, Math.max(...xs) - x);
  const tpY = hasCustomTp ? p2.y : p0.y - 2 * (p1.y - p0.y);
  const tpPrice = hasCustomTp ? overlay.points[2].value : takeProfitPrice(v0, v1);
  const stopFirst = RECT(x, Math.min(p0.y, p1.y), w, Math.abs(p1.y - p0.y), FILL(DOWN, '33'));
  const profit = RECT(x, Math.min(p0.y, tpY), w, Math.abs(tpY - p0.y), FILL(UP, '33'));
  const stopOk = side === 'long' ? v1 < v0 : v1 > v0;
  const tpOk = side === 'long' ? tpPrice > v0 : tpPrice < v0;
  const rr = riskReward(v0, v1, tpPrice);
  const baseLabel = !stopOk
    ? 'Stop is on the wrong side'
    : !tpOk
      ? 'Target is on the wrong side'
      : `${side === 'long' ? 'Long' : 'Short'}  R:R ${rr.toFixed(1)}`;
  const note = getDrawingNoteText(overlay.extendData);
  const label = note ? `${note} · ${baseLabel}` : baseLabel;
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
    createPointFigures: (params) => {
      const { coordinates } = params;
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      return appendNoteFigure('rect', params, [{
        type: 'rect',
        attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) },
        styles: { style: 'stroke_fill' },
      }]);
    },
  },
  {
    name: 'circle',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: (params) => {
      const { coordinates } = params;
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      return appendNoteFigure('circle', params, [{ type: 'circle', attrs: { x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y) }, styles: { style: 'stroke_fill' } }]);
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
    createPointFigures: (params) => {
      const { coordinates } = params;
      if (coordinates.length < 2) return [];
      return appendNoteFigure('arrow', params, [
        { type: 'line', attrs: { coordinates: [coordinates[0], coordinates[1]] } },
        { type: 'line', attrs: { coordinates: arrowHead(coordinates[0], coordinates[1]) } },
      ]);
    },
  },
  {
    name: 'triangle',
    totalStep: 4,
    needDefaultPointFigure: true,
    createPointFigures: (params) => {
      const { coordinates } = params;
      return appendNoteFigure('triangle', params, [
        coordinates.length >= 3
          ? { type: 'polygon', attrs: { coordinates }, styles: { style: 'stroke_fill', color: FILL(ACCENT, '26') } }
          : { type: 'line', attrs: { coordinates } },
      ]);
    },
  },
  {
    name: 'ellipse',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: (params) => {
      const { coordinates } = params;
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
      return appendNoteFigure('ellipse', params, [{ type: 'polygon', attrs: { coordinates: ring }, styles: { style: 'stroke_fill', color: FILL(ACCENT, '1f') } }]);
    },
  },
  {
    name: 'fibonacciLine',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: (params) => appendNoteFigure('fibonacciLine', params, fibRetracementFigures(params)),
  },
  {
    name: 'fibExtension',
    totalStep: 4,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: (params) => {
      const { coordinates, overlay, bounding } = params;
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
      return appendNoteFigure('fibExtension', params, figs);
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
    createPointFigures: (params) => {
      const { coordinates, overlay } = params;
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const [v0, v1] = overlay.points.map((p) => p.value);
      const up = v1 >= v0;
      const x = Math.min(a.x, b.x);
      const w = Math.max(60, Math.abs(b.x - a.x));
      const mid = x + w / 2;
      return appendNoteFigure('priceRange', params, [
        RECT(x, Math.min(a.y, b.y), w, Math.abs(b.y - a.y), FILL(up ? UP : DOWN, '26')),
        LINE([{ x: mid, y: a.y }, { x: mid, y: b.y }], up ? UP : DOWN),
        LINE(arrowHead({ x: mid, y: a.y }, { x: mid, y: b.y }, 8), up ? UP : DOWN),
        TEXT(mid, (a.y + b.y) / 2, changeText(v0, v1), { align: 'center' }, { backgroundColor: up ? UP : DOWN }),
      ]);
    },
  },
  {
    name: 'dateRange',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    createPointFigures: (params) => {
      const { coordinates, overlay, bounding } = params;
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const [t0, t1] = overlay.points.map((p) => p.timestamp);
      const x = Math.min(a.x, b.x);
      const w = Math.abs(b.x - a.x);
      const mid = bounding.height / 2;
      return appendNoteFigure('dateRange', params, [
        RECT(x, 0, w, bounding.height, FILL(ACCENT, '1f')),
        LINE([{ x: a.x, y: 0 }, { x: a.x, y: bounding.height }], ACCENT),
        LINE([{ x: b.x, y: 0 }, { x: b.x, y: bounding.height }], ACCENT),
        LINE([{ x: a.x, y: mid }, { x: b.x, y: mid }], ACCENT),
        TEXT(x + w / 2, mid, spanText(t0, t1), { align: 'center' }),
      ]);
    },
  },
  {
    name: 'measure',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: (params) => {
      const { coordinates, overlay } = params;
      if (coordinates.length < 2) return [];
      const [a, b] = coordinates;
      const [p0, p1] = overlay.points;
      const up = p1.value >= p0.value;
      const color = up ? UP : DOWN;
      const x = Math.min(a.x, b.x);
      const w = Math.abs(b.x - a.x);
      return appendNoteFigure('measure', params, [
        RECT(x, Math.min(a.y, b.y), w, Math.abs(b.y - a.y), FILL(color, '26')),
        LINE([a, b], color),
        LINE(arrowHead(a, b, 9), color),
        TEXT((a.x + b.x) / 2, Math.max(a.y, b.y) + 16, `${changeText(p0.value, p1.value)}  ${spanText(p0.timestamp, p1.timestamp)}`, { align: 'center' }, { backgroundColor: color }),
      ]);
    },
  },
  {
    name: 'terminalPriceLine',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, overlay, yAxis }) => {
      if (!coordinates.length) return [];
      const meta = overlay.extendData || {};
      const isEntryWithActions = meta.kind === 'pos_entry' && Number(meta.entryPrice) > 0;
      const price = isEntryWithActions ? Number(meta.entryPrice) : Number(overlay.points[0]?.value);
      const y = isEntryWithActions && yAxis ? yAxis.convertToPixel(price) : coordinates[0].y;
      const draggable = Boolean(meta.draggable);
      const clearable = Boolean(meta.clearable);
      const dashed = Boolean(meta.dashed);
      const { text: label, color } = buildTerminalLabel(price, meta);
      const clickOnly = ['onPressedMoveStart', 'onPressedMoving', 'onPressedMoveEnd'];
      const figs = [];

      const clearW = clearable ? measureText('×', 12, 700) + 12 : 0;

      // Generous 20px transparent vertical drag zone across the line (stops before the × clear button)
      if (draggable) {
        const dragWidth = Math.max(0, clearable ? bounding.width - clearW - 14 : bounding.width);
        figs.push({
          key: 'drag_bar',
          type: 'rect',
          attrs: { x: 0, y: y - 10, width: dragWidth, height: 20 },
          styles: { style: 'fill', color: 'rgba(0,0,0,0)', borderSize: 0 },
        });
      }

      figs.push({
        key: 'line',
        type: 'line',
        attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] },
        styles: {
          color,
          size: dashed ? 1.25 : 1.5,
          style: dashed ? 'dashed' : 'solid',
          dashedValue: [5, 4],
        },
        ignoreEvent: true,
      });

      let cursorRight = bounding.width - 8;

      if (clearable) {
        figs.push({
          key: 'clear',
          type: 'text',
          attrs: { x: cursorRight, y, text: '×', align: 'right', baseline: 'middle' },
          styles: {
            color: '#ffffff',
            size: 12,
            weight: 700,
            backgroundColor: '#2a2e39',
            borderColor: color,
            borderSize: 1,
            borderRadius: 4,
            paddingLeft: 6,
            paddingRight: 6,
            paddingTop: 2,
            paddingBottom: 2,
            style: 'stroke_fill',
          },
          ignoreEvent: clickOnly,
        });
        cursorRight -= clearW + 4;
      }

      if (label) {
        const padX = 7;
        const labelW = measureText(label, 11, 600) + padX * 2;
        figs.push({
          key: 'drag_pill',
          type: 'text',
          attrs: { x: cursorRight, y, text: label, align: 'right', baseline: 'middle' },
          styles: {
            color: '#ffffff',
            size: 11,
            weight: 600,
            backgroundColor: color,
            borderRadius: 4,
            paddingLeft: padX,
            paddingRight: padX,
            paddingTop: 3,
            paddingBottom: 3,
            style: 'fill',
          },
          ignoreEvent: !draggable,
        });
        cursorRight -= labelW + 5;
      }

      // Open position Entry line drag-or-click quick-attach pills when SL or TP isn't set yet
      if (meta.kind === 'pos_entry') {
        if (!meta.hasSl) {
          const slTxt = '+ SL';
          const slW = measureText(slTxt, 10.5, 700) + 12;
          figs.push({
            key: 'add_sl',
            type: 'text',
            attrs: { x: cursorRight, y, text: slTxt, align: 'right', baseline: 'middle' },
            styles: {
              color: '#ffffff',
              size: 10.5,
              weight: 700,
              backgroundColor: DOWN,
              borderRadius: 4,
              paddingLeft: 6,
              paddingRight: 6,
              paddingTop: 3,
              paddingBottom: 3,
              style: 'fill',
            },
          });
          cursorRight -= slW + 4;
        }
        if (!meta.hasTp) {
          const tpTxt = '+ TP';
          figs.push({
            key: 'add_tp',
            type: 'text',
            attrs: { x: cursorRight, y, text: tpTxt, align: 'right', baseline: 'middle' },
            styles: {
              color: '#ffffff',
              size: 10.5,
              weight: 700,
              backgroundColor: UP,
              borderRadius: 4,
              paddingLeft: 6,
              paddingRight: 6,
              paddingTop: 3,
              paddingBottom: 3,
              style: 'fill',
            },
          });
        }
      }

      return figs;
    },
    createYAxisFigures: ({ coordinates, bounding, overlay, yAxis }) => {
      if (!coordinates.length) return [];
      const meta = overlay.extendData || {};
      const isEntryWithActions = meta.kind === 'pos_entry' && Number(meta.entryPrice) > 0;
      const price = isEntryWithActions ? Number(meta.entryPrice) : Number(overlay.points[0]?.value);
      if (!Number.isFinite(price) || price <= 0) return [];
      const y = isEntryWithActions && yAxis ? yAxis.convertToPixel(price) : coordinates[0].y;
      const digits = Number.isFinite(Number(meta.digits)) ? Number(meta.digits) : 2;
      const { color } = buildTerminalLabel(price, meta);
      const isFromZero = yAxis?.isFromZero?.() ?? true;
      return [
        {
          type: 'text',
          attrs: {
            x: isFromZero ? 0 : bounding.width,
            y,
            text: fmtTermPrice(price, digits),
            align: isFromZero ? 'left' : 'right',
            baseline: 'middle',
          },
          styles: {
            color: '#ffffff',
            size: 11,
            weight: 600,
            backgroundColor: color,
            borderRadius: 3,
            paddingLeft: 5,
            paddingRight: 5,
            paddingTop: 3,
            paddingBottom: 3,
            style: 'fill',
          },
          ignoreEvent: true,
        },
      ];
    },
  },
  {
    name: 'marketBidAsk',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      if (coordinates.length < 2) return [];
      const askY = coordinates[0].y;
      const bidY = coordinates[1].y;
      const ask = Number(overlay.points[0]?.value);
      const bid = Number(overlay.points[1]?.value);
      if (!Number.isFinite(ask) || !Number.isFinite(bid) || ask <= 0 || bid <= 0) return [];
      const meta = overlay.extendData || {};
      const askColor = meta.askColor || UP;
      const bidColor = meta.bidColor || DOWN;
      const figs = [];

      const gap = Math.abs(bidY - askY);
      if (gap >= 2) {
        figs.push({
          type: 'rect',
          attrs: { x: 0, y: Math.min(askY, bidY), width: bounding.width, height: gap },
          styles: { style: 'fill', color: 'rgba(148, 163, 184, 0.06)', borderSize: 0 },
          ignoreEvent: true,
        });
      }

      figs.push(
        {
          type: 'line',
          attrs: { coordinates: [{ x: 0, y: askY }, { x: bounding.width, y: askY }] },
          styles: { color: askColor, size: 1, style: 'dashed', dashedValue: [3, 3] },
          ignoreEvent: true,
        },
        {
          type: 'line',
          attrs: { coordinates: [{ x: 0, y: bidY }, { x: bounding.width, y: bidY }] },
          styles: { color: bidColor, size: 1, style: 'dashed', dashedValue: [3, 3] },
          ignoreEvent: true,
        },
      );

      return figs;
    },
    createYAxisFigures: ({ coordinates, bounding, overlay, yAxis }) => {
      if (coordinates.length < 2) return [];
      const ask = Number(overlay.points[0]?.value);
      const bid = Number(overlay.points[1]?.value);
      if (!Number.isFinite(ask) || !Number.isFinite(bid) || ask <= 0 || bid <= 0) return [];
      const meta = overlay.extendData || {};
      const digits = Number.isFinite(Number(meta.digits)) ? Number(meta.digits) : 2;
      const askColor = meta.askColor || UP;
      const bidColor = meta.bidColor || DOWN;
      const isFromZero = yAxis?.isFromZero?.() ?? true;
      const x = isFromZero ? 0 : bounding.width;
      const align = isFromZero ? 'left' : 'right';

      let askY = coordinates[0].y;
      let bidY = coordinates[1].y;
      const minGap = 18;
      if (Math.abs(bidY - askY) < minGap) {
        const mid = (askY + bidY) / 2;
        askY = mid - minGap / 2;
        bidY = mid + minGap / 2;
      }

      const pillWidth = Math.max(56, bounding.width - 2);
      return [
        {
          type: 'text',
          attrs: { x, y: askY, text: fmtTermPrice(ask, digits), align, baseline: 'middle', width: pillWidth },
          styles: {
            color: '#ffffff',
            size: 11,
            weight: 600,
            backgroundColor: askColor,
            borderRadius: 3,
            paddingLeft: 6,
            paddingRight: 6,
            paddingTop: 2,
            paddingBottom: 2,
            style: 'fill',
          },
          ignoreEvent: true,
        },
        {
          type: 'text',
          attrs: { x, y: bidY, text: fmtTermPrice(bid, digits), align, baseline: 'middle', width: pillWidth },
          styles: {
            color: '#ffffff',
            size: 11,
            weight: 600,
            backgroundColor: bidColor,
            borderRadius: 3,
            paddingLeft: 6,
            paddingRight: 6,
            paddingTop: 2,
            paddingBottom: 2,
            style: 'fill',
          },
          ignoreEvent: true,
        },
      ];
    },
  },
];

const BUILTIN_NOTE_OVERLAYS = [
  'segment',
  'rayLine',
  'straightLine',
  'horizontalStraightLine',
  'horizontalRayLine',
  'horizontalSegment',
  'verticalStraightLine',
  'verticalRayLine',
  'verticalSegment',
  'priceLine',
  'parallelStraightLine',
  'priceChannelLine',
  'brush',
];

function wrapBuiltinOverlayWithNote(name) {
  const Cls = getOverlayClass(name);
  if (!Cls) return;
  const base = new Cls();
  if (typeof base.createPointFigures !== 'function' || base.createPointFigures.__withNote) return;
  const origCreatePointFigures = base.createPointFigures;
  const wrappedCreatePointFigures = function createPointFiguresWithNote(params) {
    const raw = origCreatePointFigures.call(this, params);
    const figs = Array.isArray(raw) ? raw.slice() : raw ? [raw] : [];
    return appendNoteFigure(name, params, figs);
  };
  wrappedCreatePointFigures.__withNote = true;

  const template = {
    name: base.name || name,
    totalStep: base.totalStep,
    drawingMode: base.drawingMode,
    lock: base.lock,
    visible: base.visible,
    zLevel: base.zLevel,
    fixedZLevel: base.fixedZLevel,
    needDefaultPointFigure: base.needDefaultPointFigure,
    needDefaultXAxisFigure: base.needDefaultXAxisFigure,
    needDefaultYAxisFigure: base.needDefaultYAxisFigure,
    mode: base.mode,
    modeSensitivity: base.modeSensitivity,
    createPointFigures: wrappedCreatePointFigures,
  };
  if (base.styles) template.styles = base.styles;
  if (base.createXAxisFigures) template.createXAxisFigures = base.createXAxisFigures;
  if (base.createYAxisFigures) template.createYAxisFigures = base.createYAxisFigures;
  if (base.performEventPressedMove) template.performEventPressedMove = base.performEventPressedMove;
  if (base.performEventMoveForDrawing) template.performEventMoveForDrawing = base.performEventMoveForDrawing;
  if (base.onDrawStart) template.onDrawStart = base.onDrawStart;
  if (base.onDrawing) template.onDrawing = base.onDrawing;
  if (base.onDrawEnd) template.onDrawEnd = base.onDrawEnd;
  registerOverlay(template);
}

let registered = false;
export function registerCustomOverlays() {
  if (registered) return;
  registered = true;
  for (const o of CUSTOM_OVERLAYS) registerOverlay(o);
  for (const name of BUILTIN_NOTE_OVERLAYS) wrapBuiltinOverlayWithNote(name);
}
