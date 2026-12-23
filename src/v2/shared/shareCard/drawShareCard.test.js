import { describe, expect, it } from 'vitest';
import { CARD_H, CARD_W, drawShareCard } from './drawShareCard.js';
import { buildCardText } from './shareCardText.js';

/**
 * A 2D context that records what was drawn. measureText: 20px per character, or whatever `measure`
 * says for the string and the font set at that moment.
 */
function fakeContext(measure = () => 20) {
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
    measureText: (s) => ({ width: String(s).length * measure(ctx.font) }),
    fillText(s, x, y) {
      texts.push({ s: String(s), x, y, font: ctx.font, color: ctx.fillStyle, align: ctx.textAlign });
    },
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
const VIOLET = { background: { type: 'preset', preset: 'violet' } };

/** Width per character grows with the font size, like a real font: 0.625 em (exact in binary). */
const pxOf = (font) => Number(/(\d+)px/.exec(font)[1]);
const scaledMeasure = (font) => pxOf(font) * 0.625;
const widthOf = (t) => t.s.length * scaledMeasure(t.font);
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** Left and right edge of a recorded text, whichever way it was aligned. */
function extent(t) {
  const w = widthOf(t);
  return t.align === 'right' ? { l: t.x - w, r: t.x } : { l: t.x, r: t.x + w };
}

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

  it('draws broker name and logo top-right when showBroker is on, and omits when off', () => {
    const brokerLogo = { width: 64, height: 64 };
    const ctxOn = fakeContext(scaledMeasure);
    drawShareCard(ctxOn, buildCardText({ ...DAY, broker: 'ST Markets' }, { showBroker: true }), {
      ...VIOLET,
      images: { brokerLogo },
    });
    const label = ctxOn.texts.find((t) => t.s === 'ST Markets');
    expect(label).toBeTruthy();
    expect(label.align).toBe('right');
    expect(label.x).toBe(CARD_W - 72);
    expect(ctxOn.images.map((i) => i.img)).toContain(brokerLogo);

    const ctxOff = fakeContext(scaledMeasure);
    drawShareCard(ctxOff, buildCardText({ ...DAY, broker: 'ST Markets' }, { showBroker: false }), {
      ...VIOLET,
      images: { brokerLogo },
    });
    expect(ctxOff.texts.some((t) => t.s === 'ST Markets')).toBe(false);
    expect(ctxOff.images).toHaveLength(0);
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

  describe('long content', () => {
    const MONEY_DAY = { ...DAY, pct: null, r: null, trades: [], more_count: 0, pnl_usd: 1e18 };

    it('keeps a normal big number at full size', () => {
      const ctx = fakeContext(scaledMeasure);
      drawShareCard(ctx, buildCardText(DAY), VIOLET);
      expect(pxOf(ctx.texts.find((t) => t.s === '+1.85%').font)).toBe(176);
    });

    it('shrinks a long big number to fit between the side margins', () => {
      const ctx = fakeContext(scaledMeasure);
      drawShareCard(ctx, buildCardText({ ...DAY, pct: 1234.56 }), VIOLET);
      const big = ctx.texts.find((t) => t.s === '+1234.56%');
      expect(pxOf(big.font)).toBeLessThan(176);
      expect(pxOf(big.font)).toBeGreaterThanOrEqual(96);
      expect(widthOf(big)).toBeLessThanOrEqual(CARD_W - 2 * 72);
    });

    it('never goes below 96px for the big number, and truncates instead of overflowing', () => {
      const ctx = fakeContext(scaledMeasure);
      drawShareCard(ctx, buildCardText(MONEY_DAY), VIOLET);
      const big = ctx.texts.find((t) => t.s.startsWith('+$1,000'));
      expect(pxOf(big.font)).toBe(96);
      expect(big.s.endsWith('…')).toBe(true);
      expect(widthOf(big)).toBeLessThanOrEqual(CARD_W - 2 * 72);
    });

    it('shrinks the R and $ line so it stays inside the margins', () => {
      const ctx = fakeContext(scaledMeasure);
      drawShareCard(ctx, buildCardText({ ...DAY, pnl_usd: 1e18 }, { showMoney: true }), VIOLET);
      const line = ctx.texts.find((t) => t.s.startsWith('+0.9R   +$1,000'));
      expect(line).toBeTruthy();
      expect(pxOf(line.font)).toBeLessThan(48);
      expect(widthOf(line)).toBeLessThanOrEqual(CARD_W - 2 * 72);
    });

    it('keeps row label, $ and value apart and inside the right margin', () => {
      const ctx = fakeContext(scaledMeasure);
      const data = {
        ...DAY,
        trades: [
          { symbol: 'XAUUSD', direction: 'buy', pnl_usd: 40, pct: 1.6461, r: 0.8 },
          { symbol: 'BTCUSD', direction: 'sell', pnl_usd: 1e15, pct: 123456789.12, r: 1 },
          { symbol: 'EURUSD', direction: 'sell', pnl_usd: 1e18, pct: null, r: null },
        ],
        more_count: 0,
      };
      drawShareCard(ctx, buildCardText(data, { showMoney: true }), VIOLET);
      const rowTexts = ctx.texts.filter((t) => t.y >= 726 && t.y < 726 + 3 * 84);
      for (const y of [726 + 56, 726 + 84 + 56, 726 + 168 + 56]) {
        const parts = rowTexts.filter((t) => t.y === y).map(extent).sort((a, b) => a.l - b.l);
        expect(parts.length).toBeGreaterThanOrEqual(2);
        expect(parts[0].l).toBeGreaterThanOrEqual(72);
        expect(parts[parts.length - 1].r).toBeLessThanOrEqual(CARD_W - 72);
        for (let i = 1; i < parts.length; i += 1) {
          expect(parts[i].l).toBeGreaterThanOrEqual(parts[i - 1].r);
        }
      }
    });

    it('truncates a long name with an ellipsis so it stops before the QR code', () => {
      const ctx = fakeContext();
      drawShareCard(ctx, buildCardText({ ...DAY, display_name: 'N'.repeat(80) }), VIOLET);
      const name = ctx.texts.find((t) => t.s.startsWith('NNN'));
      expect(name.s.endsWith('…')).toBe(true);
      expect(name.s.length).toBeLessThan(80);
      const qrLeft = CARD_W - 72 - 180;
      expect(72 + name.s.length * 20).toBeLessThanOrEqual(qrLeft);
    });

    it('never cuts an emoji in half when it truncates', () => {
      for (const display_name of ['😀'.repeat(30), `A${'😀'.repeat(30)}`, `AB${'👩‍💻'.repeat(20)}`]) {
        const ctx = fakeContext();
        drawShareCard(ctx, buildCardText({ ...DAY, display_name }), VIOLET);
        const name = ctx.texts.find((t) => t.s.endsWith('…') && t.y === 1350 - 72 - 48);
        expect(name).toBeTruthy();
        expect(name.s.length).toBeLessThan(display_name.length);
        expect(LONE_SURROGATE.test(name.s)).toBe(false);
      }
    });

    it('renders a 5-day weekly card cleanly above the QR footer', () => {
      const ctx = fakeContext(scaledMeasure);
      const week = {
        kind: 'week',
        display_name: 'Sokha',
        denomination: 'usd',
        balance_before: 10000,
        week_start: '2026-12-07',
        week_end: '2026-12-13',
        pnl_usd: 773.5,
        pct: 7.735,
        r: 4.2,
        trade_count: 18,
        win_rate: 0.6667,
        days: [
          { date: '2026-12-07', pnl_usd: 200, pct: 2, r: 1.1 },
          { date: '2026-12-08', pnl_usd: -50, pct: -0.5, r: -0.3 },
          { date: '2026-12-09', pnl_usd: 150, pct: 1.5, r: 0.8 },
          { date: '2026-12-10', pnl_usd: 300, pct: 3, r: 1.6 },
          { date: '2026-12-11', pnl_usd: 173.5, pct: 1.735, r: 1.0 },
        ],
      };
      drawShareCard(ctx, buildCardText(week, { showMoney: true }), VIOLET);
      expect(ctx.texts.some((t) => t.s === 'Weekly P&L')).toBe(true);
      expect(ctx.texts.some((t) => t.s === 'Fri, 11 Dec')).toBe(true);
      const friText = ctx.texts.find((t) => t.s === 'Fri, 11 Dec');
      const qrTop = CARD_H - 72 - 180;
      expect(friText.y).toBeLessThan(qrTop - 20);
    });
  });
});
