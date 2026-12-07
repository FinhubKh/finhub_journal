import { describe, expect, it } from 'vitest';
import { CARD_H, CARD_W, drawShareCard } from './drawShareCard.js';
import { buildCardText } from './shareCardText.js';

/** A 2D context that records what was drawn. measureText: 20px per character. */
function fakeContext() {
  const texts = [];
  const images = [];
  const ctx = {
    texts,
    images,
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    clearRect() {},
    fillRect() {},
    beginPath() {},
    roundRect() {},
    rect() {},
    arc() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    measureText: (s) => ({ width: String(s).length * 20 }),
    fillText(s, x, y) { texts.push({ s: String(s), x, y, font: ctx.font, color: ctx.fillStyle }); },
    drawImage(img, x, y, w, h) { images.push({ img, x, y, w, h }); },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  return ctx;
}

const DAY = {
  kind: 'day', display_name: 'Sokha', account_name: 'Live', denomination: 'usd',
  pnl_usd: 45, pct: 1.8519, r: 0.9, date: '2026-11-10', trade_count: 5, win_rate: 0.6,
  trades: [
    { symbol: 'XAUUSD', direction: 'buy', pnl_usd: 40, pct: 1.6461, r: 0.8 },
    { symbol: 'EURUSD', direction: 'sell', pnl_usd: 25, pct: 1.0288, r: 0.5 },
    { symbol: 'BTCUSD', direction: 'sell', pnl_usd: -15, pct: -0.6173, r: -0.3 },
  ],
  more_count: 2, more_pnl_usd: -5, more_pct: -0.2058, more_r: -0.1,
};

const strings = (ctx) => ctx.texts.map((t) => t.s);

describe('drawShareCard', () => {
  it('is 1080×1350', () => {
    expect([CARD_W, CARD_H]).toEqual([1080, 1350]);
  });

  it('draws the day card text without $ by default', () => {
    const ctx = fakeContext();
    drawShareCard(ctx, buildCardText(DAY), { background: { type: 'preset', preset: 'violet' } });
    const s = strings(ctx);
    for (const want of ['FinHubKH', 'Daily P&L', 'Tue, 10 Nov 2026 · 5 trades · 60% win', '+1.85%', '+0.9R',
      'XAUUSD Long', '+1.65%', '+2 more', '-0.21%', 'Sokha', 'finhubkh.com']) {
      expect(s).toContain(want);
    }
    expect(s.some((x) => x.includes('$'))).toBe(false);
  });

  it('draws $ next to the R and on each row when Show $ is on', () => {
    const ctx = fakeContext();
    drawShareCard(ctx, buildCardText(DAY, { showMoney: true }), { background: { type: 'preset', preset: 'violet' } });
    const s = strings(ctx);
    expect(s).toContain('+0.9R   +$45.00');
    expect(s).toContain('+$40.00');
    expect(s).toContain('-$5.00');
  });

  it('colours the big number by tone', () => {
    const ctx = fakeContext();
    drawShareCard(ctx, buildCardText({ ...DAY, pct: -1, pnl_usd: -10 }), { background: { type: 'preset', preset: 'violet' } });
    const big = ctx.texts.find((t) => t.s === '-1.00%');
    expect(big.color).toBe('#fb7185');
  });

  it('draws the position stats and the Long/Short tag', () => {
    const ctx = fakeContext();
    drawShareCard(ctx, buildCardText({
      kind: 'position', display_name: null, account_name: 'Live', denomination: 'usd',
      pnl_usd: -60, pct: -2.6374, r: -1.2, symbol: 'XAUUSD', direction: 'sell',
      open_time: '2026-11-20T10:48:00Z', close_time: '2026-11-20T14:00:00Z',
      entry_price: 2641.2, exit_price: 2668.9, trade_date: '2026-11-20',
    }), { background: { type: 'preset', preset: 'ocean' } });
    const s = strings(ctx);
    for (const want of ['XAUUSD', 'Short', '-2.64%', 'Entry', '2,641.20', 'Exit', 'Held', '3h 12m', 'Account', 'Live']) {
      expect(s).toContain(want);
    }
    expect(s).toContain('finhubkh.com');
  });

  it('draws the logo, QR and a photo background when given', () => {
    const ctx = fakeContext();
    const logo = { width: 64, height: 64 };
    const qr = { width: 512, height: 512 };
    const photo = { width: 1080, height: 1350 };
    drawShareCard(ctx, buildCardText(DAY), { background: { type: 'photo' }, images: { logo, qr, photo } });
    expect(ctx.images.map((i) => i.img)).toEqual([photo, logo, qr]);
    const q = ctx.images[2];
    expect(q.x + q.w).toBeLessThanOrEqual(CARD_W - 72);
    expect(q.y + q.h).toBeLessThanOrEqual(CARD_H - 72);
  });

  it('keeps the month heatmap above the footer', () => {
    const ctx = fakeContext();
    const fills = [];
    ctx.roundRect = (x, y, w, h) => fills.push({ x, y, w, h });
    drawShareCard(ctx, buildCardText({
      kind: 'month', display_name: 'Sokha', denomination: 'usd', pnl_usd: 315, pct: 28.6364, r: 3,
      trade_count: 9, win_rate: 0.5556, month: '2026-08-01', green_days: 3, red_days: 1, days: [],
    }), { background: { type: 'preset', preset: 'violet' } });
    // August 2026 needs 6 week rows (starts on a Saturday). Heatmap cells are the 44px-tall rects.
    const cells = fills.filter((f) => f.h === 44);
    expect(cells).toHaveLength(31);
    const lowest = Math.max(...cells.map((f) => f.y + f.h));
    expect(lowest).toBeLessThan(CARD_H - 72 - 180);
  });
});
