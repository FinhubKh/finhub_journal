import { describe, expect, it } from 'vitest';
import {
  NO_BALANCE_NOTE,
  buildCardText,
  dayLong,
  fmtPct,
  fmtRShort,
  heatmapCells,
  heldLabel,
  initialAccountId,
  sideLabel,
} from './shareCardText.js';

const POSITION = {
  kind: 'position', display_name: 'Sokha', account_name: 'Live', denomination: 'usd',
  balance_before: 2275, pnl_usd: -60, pct: -2.6374, r: -1.2,
  symbol: 'XAUUSD', direction: 'sell',
  open_time: '2026-11-20T10:48:00Z', close_time: '2026-11-20T14:00:00Z',
  entry_price: 2641.2, exit_price: 2668.9, trade_date: '2026-11-20',
};

const DAY = {
  kind: 'day', display_name: 'Sokha', account_name: 'Live', denomination: 'usd',
  balance_before: 2430, pnl_usd: 45, pct: 1.8519, r: 0.9,
  date: '2026-11-10', trade_count: 5, win_rate: 0.6,
  trades: [
    { symbol: 'XAUUSD', direction: 'buy', pnl_usd: 40, pct: 1.6461, r: 0.8 },
    { symbol: 'EURUSD', direction: 'sell', pnl_usd: 25, pct: 1.0288, r: 0.5 },
    { symbol: 'BTCUSD', direction: 'sell', pnl_usd: -15, pct: -0.6173, r: -0.3 },
  ],
  more_count: 2, more_pnl_usd: -5, more_pct: -0.2058, more_r: -0.1,
};

const DAY_NO_BALANCE = {
  kind: 'day', display_name: null, account_name: 'Manual', denomination: 'cent',
  balance_before: null, pnl_usd: 30, pct: null, r: 1.5,
  date: '2026-11-05', trade_count: 1, win_rate: 1,
  trades: [{ symbol: 'EURUSD', direction: 'buy', pnl_usd: 30, pct: null, r: 1.5 }],
  more_count: 0, more_pnl_usd: 0, more_pct: null, more_r: 0,
};

const MONTH = {
  kind: 'month', display_name: 'Sokha', account_name: 'Live', denomination: 'usd',
  balance_before: 1100, pnl_usd: 315, pct: 28.6364, r: 3, trade_count: 9, win_rate: 0.5556,
  month: '2026-11-01', green_days: 3, red_days: 1,
  days: [
    { date: '2026-11-03', pnl_usd: 30, level: 1 },
    { date: '2026-11-04', pnl_usd: 300, level: 2 },
    { date: '2026-11-10', pnl_usd: 45, level: 1 },
    { date: '2026-11-20', pnl_usd: -60, level: -1 },
  ],
};

describe('formatters', () => {
  it('formats percents with a sign and 2 decimals', () => {
    expect(fmtPct(2.4)).toBe('+2.40%');
    expect(fmtPct(-0.6173)).toBe('-0.62%');
    expect(fmtPct(0)).toBe('0.00%');
    expect(fmtPct(0.001)).toBe('0.00%');
  });

  it('formats R with a sign and 1 decimal', () => {
    expect(fmtRShort(2.06)).toBe('+2.1R');
    expect(fmtRShort(-1.2)).toBe('-1.2R');
    expect(fmtRShort(0)).toBe('0.0R');
  });

  it('maps direction to Long / Short', () => {
    expect(sideLabel('buy')).toBe('Long');
    expect(sideLabel('SELL ')).toBe('Short');
    expect(sideLabel('long')).toBe('Long');
    expect(sideLabel(null)).toBe(null);
    expect(sideLabel('')).toBe(null);
  });

  it('formats time held', () => {
    expect(heldLabel('2026-11-20T10:48:00Z', '2026-11-20T14:00:00Z')).toBe('3h 12m');
    expect(heldLabel('2026-11-20T10:00:00Z', '2026-11-20T10:45:00Z')).toBe('45m');
    expect(heldLabel('2026-11-18T10:00:00Z', '2026-11-20T14:00:00Z')).toBe('2d 4h');
    expect(heldLabel(null, '2026-11-20T14:00:00Z')).toBe(null);
    expect(heldLabel('2026-11-20T14:00:00Z', '2026-11-20T10:00:00Z')).toBe(null);
  });

  it('formats a long day without time-zone drift', () => {
    expect(dayLong('2026-11-10')).toBe('Tue, 10 Nov 2026');
  });
});

describe('heatmapCells', () => {
  it('pads to Monday and marks trading days with their level', () => {
    const cells = heatmapCells('2026-11-01', MONTH.days);
    // 1 Nov 2026 is a Sunday: 6 blanks, then 30 days.
    expect(cells).toHaveLength(36);
    expect(cells.slice(0, 6).every((c) => c.blank)).toBe(true);
    expect(cells[6]).toEqual({ day: 1, level: null });
    expect(cells[6 + 3]).toEqual({ day: 4, level: 2 });
    expect(cells[6 + 19]).toEqual({ day: 20, level: -1 });
  });
});

describe('buildCardText', () => {
  it('builds a position card with % as the big number', () => {
    const t = buildCardText(POSITION);
    expect(t.heading).toBe('XAUUSD');
    expect(t.side).toBe('Short');
    expect(t.subtitle).toMatch(/^Closed 20 Nov 2026 · \d{2}:\d{2}$/);
    expect(t.big).toEqual({ text: '-2.64%', tone: 'bad' });
    expect(t.bigSub).toBe('-1.2R');
    expect(t.money).toBe(null);
    expect(t.stats).toEqual([
      { label: 'Entry', value: '2,641.20' },
      { label: 'Exit', value: '2,668.90' },
      { label: 'Held', value: '3h 12m' },
      { label: 'Account', value: 'Live' },
    ]);
    expect(t.name).toBe('Sokha');
    expect(t.site).toBe('finhubkh.com');
    expect(t.note).toBe(null);
  });

  it('adds $ only when asked and hides the name when asked', () => {
    const t = buildCardText(POSITION, { showMoney: true, showName: false });
    expect(t.money).toBe('-$60.00');
    expect(t.name).toBe(null);
  });

  it('leaves out position fields a manual trade lacks', () => {
    const t = buildCardText({
      ...POSITION, symbol: null, direction: null, open_time: null, close_time: null,
      entry_price: null, exit_price: null, pct: null, r: 0.5, pnl_usd: 10,
    });
    expect(t.heading).toBe('Trade');
    expect(t.side).toBe(null);
    expect(t.subtitle).toBe('Closed 20 Nov 2026');
    expect(t.stats).toEqual([{ label: 'Account', value: 'Live' }]);
    expect(t.big).toEqual({ text: '+0.5R', tone: 'good' });
    expect(t.bigSub).toBe(null);
    expect(t.note).toBe(NO_BALANCE_NOTE);
  });

  it('builds a day card with the top trades and a "+N more" row', () => {
    const t = buildCardText(DAY, { showMoney: true });
    expect(t.heading).toBe('Daily P&L');
    expect(t.subtitle).toBe('Tue, 10 Nov 2026 · 5 trades · 60% win');
    expect(t.big).toEqual({ text: '+1.85%', tone: 'good' });
    expect(t.bigSub).toBe('+0.9R');
    expect(t.money).toBe('+$45.00');
    expect(t.rows).toEqual([
      { label: 'XAUUSD Long', value: '+1.65%', tone: 'good', money: '+$40.00', muted: false },
      { label: 'EURUSD Short', value: '+1.03%', tone: 'good', money: '+$25.00', muted: false },
      { label: 'BTCUSD Short', value: '-0.62%', tone: 'bad', money: '-$15.00', muted: false },
      { label: '+2 more', value: '-0.21%', tone: 'bad', money: '-$5.00', muted: true },
    ]);
  });

  it('falls back to R on a day without a known balance', () => {
    const t = buildCardText(DAY_NO_BALANCE, { showMoney: true });
    expect(t.big).toEqual({ text: '+1.5R', tone: 'good' });
    expect(t.bigSub).toBe(null);
    expect(t.money).toBe('+¢30.00');
    expect(t.rows).toEqual([{ label: 'EURUSD Long', value: '+1.5R', tone: 'good', money: '+¢30.00', muted: false }]);
    expect(t.subtitle).toBe('Thu, 5 Nov 2026 · 1 trade · 100% win');
    expect(t.name).toBe(null);
    expect(t.note).toBe(NO_BALANCE_NOTE);
  });

  it('builds a month card with heatmap and R · win rate under the big number', () => {
    const t = buildCardText(MONTH);
    expect(t.heading).toBe('November 2026');
    expect(t.subtitle).toBe('3 green days · 1 red day');
    expect(t.big).toEqual({ text: '+28.64%', tone: 'good' });
    expect(t.bigSub).toBe('+3.0R · 56% win');
    expect(t.heat).toHaveLength(36);
    expect(t.stats).toEqual([]);
  });
});

describe('initialAccountId', () => {
  const accounts = [
    { id: 'a', is_default: false },
    { id: 'b', is_default: true },
  ];
  it('keeps the requested account when the user has it', () => {
    expect(initialAccountId(accounts, 'a')).toBe('a');
  });
  it('falls back to the default account, then the first', () => {
    expect(initialAccountId(accounts, null)).toBe('b');
    expect(initialAccountId(accounts, 'gone')).toBe('b');
    expect(initialAccountId([{ id: 'x' }], null)).toBe('x');
    expect(initialAccountId([], null)).toBe(null);
  });
});
