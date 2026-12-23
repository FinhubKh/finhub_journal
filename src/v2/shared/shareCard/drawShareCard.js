import { PRESETS, PRESET_STOPS } from './backgrounds';

/** Draws one share card (text object from buildCardText) on a 2D context. No React, no fetching. */

export const CARD_W = 1080;
export const CARD_H = 1350;

const PAD = 72;
const SANS = 'Urbanist, system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const QR_SIZE = 180;

const C = {
  text: '#fafafa',
  muted: '#a1a1aa',
  soft: '#d4d4d8',
  line: 'rgba(52, 211, 153, 0.25)',
  ring: 'rgba(52, 211, 153, 0.35)',
};
const TONE = { good: '#34d399', bad: '#fb7185', flat: '#fafafa' };
const HEAT = {
  2: '#34d399',
  1: 'rgba(52, 211, 153, 0.55)',
  0: 'rgba(255, 255, 255, 0.18)',
  '-1': 'rgba(251, 113, 133, 0.55)',
  '-2': '#fb7185',
  none: 'rgba(255, 255, 255, 0.06)',
};
const TAG = {
  Long: { bg: 'rgba(52, 211, 153, 0.18)', fg: '#34d399' },
  Short: { bg: 'rgba(251, 113, 133, 0.18)', fg: '#fb7185' },
};

// Figures that can be long get a font builder, so they can step down in size to fit.
const bigFont = (px) => `600 ${px}px ${MONO}`;
const bigSubFont = (px) => `500 ${px}px ${MONO}`;
const rowValueFont = (px) => `600 ${px}px ${MONO}`;
const rowMoneyFont = (px) => `400 ${px}px ${MONO}`;

const F = {
  brand: `700 44px ${SANS}`,
  broker: `600 34px ${SANS}`,
  heading: `700 72px ${SANS}`,
  tag: `700 36px ${SANS}`,
  subtitle: `500 36px ${SANS}`,
  big: bigFont(176),
  bigSub: bigSubFont(48),
  label: `500 34px ${SANS}`,
  value: `600 48px ${MONO}`,
  row: `500 38px ${MONO}`,
  rowValue: rowValueFont(38),
  rowMoney: rowMoneyFont(32),
  name: `700 44px ${SANS}`,
  site: `500 32px ${SANS}`,
};

const CONTENT_W = CARD_W - PAD * 2;
// Row layout: label | $ | value, right-aligned. The label always keeps at least LABEL_MIN.
const ROW_GAP = 28;
const LABEL_GAP = 24;
const LABEL_MIN = 160;
const LABEL_MAX = 420;
const ROW_VALUE_MAX = 340;

/** Wait until the card fonts are ready, so the first draw doesn't use a fallback font. */
export async function ensureCardFonts(doc = globalThis.document) {
  if (!doc?.fonts?.load) return;
  await Promise.all(Object.values(F).map((f) => doc.fonts.load(f).catch(() => null)));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawText(ctx, str, x, y, font, color, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

/** Cut `str` to `maxWidth` with a trailing "…". Cuts by code point, so an emoji is never split. */
function fit(ctx, str, font, maxWidth) {
  ctx.font = font;
  if (ctx.measureText(str).width <= maxWidth) return str;
  const chars = Array.from(str);
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
  return `${chars.join('')}…`;
}

/**
 * Largest font from `max` down to `min` (step `step`) in which `str` fits `maxWidth`.
 * At `min` it still doesn't fit, it is truncated. Returns { text, font, width } measured at that font.
 */
function shrinkToFit(ctx, str, fontAt, { max, min, step, maxWidth }) {
  let px = max;
  ctx.font = fontAt(px);
  while (px > min && ctx.measureText(str).width > maxWidth) {
    px = Math.max(min, px - step);
    ctx.font = fontAt(px);
  }
  const font = fontAt(px);
  const text = fit(ctx, str, font, maxWidth);
  ctx.font = font;
  return { text, font, width: ctx.measureText(text).width };
}

function drawBackground(ctx, background, photo) {
  if (background?.type === 'photo' && photo) {
    const scale = Math.max(CARD_W / photo.width, CARD_H / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    ctx.drawImage(photo, (CARD_W - w) / 2, (CARD_H - h) / 2, w, h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    return;
  }
  const preset = PRESETS.find((p) => p.id === background?.preset) || PRESETS[0];
  const g = ctx.createLinearGradient(0, 0, CARD_W * 0.6, CARD_H);
  preset.stops.forEach((color, i) => g.addColorStop(PRESET_STOPS[i], color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = C.ring;
  ctx.lineWidth = 3;
  for (const r of [420, 270]) {
    ctx.beginPath();
    ctx.arc(CARD_W - 60, 60, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawTag(ctx, label, x, baseline) {
  const style = TAG[label] || TAG.Long;
  ctx.font = F.tag;
  const w = ctx.measureText(label).width + 40;
  ctx.fillStyle = style.bg;
  roundRect(ctx, x, baseline - 50, w, 60, 12);
  ctx.fill();
  drawText(ctx, label, x + 20, baseline - 8, F.tag, style.fg);
}

function drawStats(ctx, stats, top) {
  stats.forEach((s, i) => {
    const x = PAD + (i % 2) * 468;
    const y = top + Math.floor(i / 2) * 120;
    drawText(ctx, s.label, x, y + 34, F.label, C.muted);
    drawText(ctx, fit(ctx, s.value, F.value, 440), x, y + 90, F.value, C.text);
  });
}

function drawRows(ctx, rows, top) {
  const right = CARD_W - PAD;
  // Compact 68px step for 5-row weekly cards keeps all Mon–Fri rows cleanly above the QR footer.
  const compact = rows.length > 4;
  const step = compact ? 68 : 84;
  const baseline = compact ? 46 : 56;
  const maxValPx = compact ? 34 : 38;
  const maxMoneyPx = compact ? 28 : 32;
  const labelFont = compact ? `500 34px ${MONO}` : F.row;

  rows.forEach((row, i) => {
    const y = top + i * step;
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, CONTENT_W, 2);

    const value = shrinkToFit(ctx, row.value, rowValueFont, { max: maxValPx, min: 22, step: 2, maxWidth: ROW_VALUE_MAX });
    drawText(ctx, value.text, right, y + baseline, value.font, TONE[row.tone] || C.text, 'right');
    let left = right - value.width;

    if (row.money) {
      const room = CONTENT_W - value.width - ROW_GAP - LABEL_GAP - LABEL_MIN;
      const money = shrinkToFit(ctx, row.money, rowMoneyFont, { max: maxMoneyPx, min: 20, step: 2, maxWidth: room });
      drawText(ctx, money.text, right - value.width - ROW_GAP, y + baseline, money.font, C.muted, 'right');
      left = right - value.width - ROW_GAP - money.width;
    }

    const labelMax = Math.min(LABEL_MAX, left - LABEL_GAP - PAD);
    drawText(ctx, fit(ctx, row.label, labelFont, labelMax), PAD, y + baseline, labelFont, row.muted ? C.muted : C.text);
  });
}

function drawHeat(ctx, cells, top) {
  const gap = 10;
  const size = 44;
  const w = (CONTENT_W - gap * 6) / 7;
  cells.forEach((cell, i) => {
    if (cell.blank) return;
    const x = PAD + (i % 7) * (w + gap);
    const y = top + Math.floor(i / 7) * (size + gap);
    ctx.fillStyle = cell.level == null ? HEAT.none : HEAT[cell.level] || HEAT.none;
    roundRect(ctx, x, y, w, size, 8);
    ctx.fill();
  });
}

function drawFooter(ctx, t, qr) {
  const qx = CARD_W - PAD - QR_SIZE;
  const qy = CARD_H - PAD - QR_SIZE;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, qx, qy, QR_SIZE, QR_SIZE, 12);
  ctx.fill();
  if (qr) ctx.drawImage(qr, qx + 12, qy + 12, QR_SIZE - 24, QR_SIZE - 24);
  if (t.name) drawText(ctx, fit(ctx, t.name, F.name, qx - PAD - 40), PAD, CARD_H - PAD - 48, F.name, C.text);
  drawText(ctx, t.site, PAD, CARD_H - PAD, F.site, C.muted);
}

/**
 * ctx: 2D context of a CARD_W × CARD_H canvas. t: buildCardText() result.
 * background: { type: 'preset', preset } | { type: 'photo' }. images: { logo, qr, photo } (any may be missing).
 */
export function drawShareCard(ctx, t, { background, images = {} } = {}) {
  ctx.clearRect(0, 0, CARD_W, CARD_H);
  drawBackground(ctx, background, images.photo);

  if (images.logo) ctx.drawImage(images.logo, PAD, PAD, 64, 64);
  drawText(ctx, 'FinHubKH', PAD + 84, PAD + 48, F.brand, C.text);

  if (t.broker) {
    const logoSize = images.brokerLogo ? 48 : 0;
    const logoGap = images.brokerLogo ? 14 : 0;
    const maxBrokerW = Math.max(120, CONTENT_W - 360 - logoSize - logoGap);
    const label = fit(ctx, t.broker, F.broker, maxBrokerW);
    ctx.font = F.broker;
    const textW = ctx.measureText(label).width;
    drawText(ctx, label, CARD_W - PAD, PAD + 44, F.broker, C.soft, 'right');
    if (images.brokerLogo) {
      const lx = CARD_W - PAD - textW - logoGap - logoSize;
      const ly = PAD + 8;
      ctx.save();
      roundRect(ctx, lx, ly, logoSize, logoSize, 12);
      if (ctx.clip) ctx.clip();
      ctx.drawImage(images.brokerLogo, lx, ly, logoSize, logoSize);
      ctx.restore();
    }
  }

  let y = 300;
  const heading = fit(ctx, t.heading, F.heading, CARD_W - PAD * 2 - 240);
  drawText(ctx, heading, PAD, y, F.heading, C.text);
  if (t.side) {
    ctx.font = F.heading;
    drawTag(ctx, t.side, PAD + ctx.measureText(heading).width + 28, y);
  }
  if (t.subtitle) drawText(ctx, fit(ctx, t.subtitle, F.subtitle, CARD_W - PAD * 2), PAD, y + 60, F.subtitle, C.muted);

  y = 560;
  const big = shrinkToFit(ctx, t.big.text, bigFont, { max: 176, min: 96, step: 8, maxWidth: CONTENT_W });
  drawText(ctx, big.text, PAD, y, big.font, TONE[t.big.tone] || C.text);
  const sub = [t.bigSub, t.money].filter(Boolean).join('   ');
  if (sub) {
    const line = shrinkToFit(ctx, sub, bigSubFont, { max: 48, min: 28, step: 4, maxWidth: CONTENT_W });
    drawText(ctx, line.text, PAD, y + 76, line.font, C.soft);
  }

  const body = 726;
  if (t.kind === 'day' || t.kind === 'week') drawRows(ctx, t.rows, body);
  else if (t.kind === 'month' && t.heat) drawHeat(ctx, t.heat, body);
  if (t.stats.length) drawStats(ctx, t.stats, body);

  drawFooter(ctx, t, images.qr);
}
