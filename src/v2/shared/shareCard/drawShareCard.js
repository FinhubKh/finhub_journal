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
  line: 'rgba(167, 139, 250, 0.25)',
  ring: 'rgba(167, 139, 250, 0.35)',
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

const F = {
  brand: `700 44px ${SANS}`,
  heading: `700 72px ${SANS}`,
  tag: `700 36px ${SANS}`,
  subtitle: `500 36px ${SANS}`,
  big: `600 176px ${MONO}`,
  bigSub: `500 48px ${MONO}`,
  label: `500 34px ${SANS}`,
  value: `600 48px ${MONO}`,
  row: `500 38px ${MONO}`,
  rowValue: `600 38px ${MONO}`,
  rowMoney: `400 32px ${MONO}`,
  name: `700 44px ${SANS}`,
  site: `500 32px ${SANS}`,
};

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

function fit(ctx, str, font, maxWidth) {
  ctx.font = font;
  if (ctx.measureText(str).width <= maxWidth) return str;
  let s = str;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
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
  rows.forEach((row, i) => {
    const y = top + i * 84;
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, CARD_W - PAD * 2, 2);
    drawText(ctx, fit(ctx, row.label, F.row, 420), PAD, y + 56, F.row, row.muted ? C.muted : C.text);
    drawText(ctx, row.value, right, y + 56, F.rowValue, TONE[row.tone] || C.text, 'right');
    if (row.money) {
      ctx.font = F.rowValue;
      const valueWidth = ctx.measureText(row.value).width;
      drawText(ctx, row.money, right - valueWidth - 28, y + 56, F.rowMoney, C.muted, 'right');
    }
  });
}

function drawHeat(ctx, cells, top) {
  const gap = 10;
  const size = 44;
  const w = (CARD_W - PAD * 2 - gap * 6) / 7;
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

  let y = 300;
  const heading = fit(ctx, t.heading, F.heading, CARD_W - PAD * 2 - 240);
  drawText(ctx, heading, PAD, y, F.heading, C.text);
  if (t.side) {
    ctx.font = F.heading;
    drawTag(ctx, t.side, PAD + ctx.measureText(heading).width + 28, y);
  }
  if (t.subtitle) drawText(ctx, fit(ctx, t.subtitle, F.subtitle, CARD_W - PAD * 2), PAD, y + 60, F.subtitle, C.muted);

  y = 560;
  drawText(ctx, t.big.text, PAD, y, F.big, TONE[t.big.tone] || C.text);
  const sub = [t.bigSub, t.money].filter(Boolean).join('   ');
  if (sub) drawText(ctx, sub, PAD, y + 76, F.bigSub, C.soft);

  const body = 726;
  if (t.kind === 'day') drawRows(ctx, t.rows, body);
  else if (t.kind === 'month' && t.heat) drawHeat(ctx, t.heat, body);
  if (t.stats.length) drawStats(ctx, t.stats, body);

  drawFooter(ctx, t, images.qr);
}
