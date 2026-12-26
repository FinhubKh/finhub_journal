import { describe, expect, it } from 'vitest';
import {
  NO_BALANCE_NOTE,
  buildCardText,
  dayLong,
  dayShort,
  fmtPct,
  fmtRShort,
  heatmapCells,
  heldLabel,
  initialAccountId,
  preferredAccountForTrades,
  sideLabel,
  weekRangeLong,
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

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The expected "Closed ..." subtitle for an instant, in the machine's own time zone. */
function localClosedLabel(iso) {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `Closed ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()} · ${hh}:${mm}`;
}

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
  it('has no blanks when the month starts on a Monday', () => {
    // 1 Jun 2026 is a Monday: no padding, 30 days.
    const cells = heatmapCells('2026-06-01', [{ date: '2026-06-02', pnl_usd: 0, level: 0 }]);
    expect(cells).toHaveLength(30);
    expect(cells.some((c) => c.blank)).toBe(false);
    expect(cells[0]).toEqual({ day: 1, level: null });
    expect(cells[1]).toEqual({ day: 2, level: 0 });
    expect(cells[29]).toEqual({ day: 30, level: null });
  });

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
    expect(t.subtitle).toBe(localClosedLabel(POSITION.close_time));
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

  it('shows or hides the broker cleanly and ignores "Other / not listed"', () => {
    expect(buildCardText({ ...MONTH, broker: 'ST Markets' }).broker).toBe('ST Markets');
    expect(buildCardText({ ...MONTH, broker: 'ST Markets' }, { showBroker: false }).broker).toBe(null);
    expect(buildCardText({ ...MONTH, broker: 'Other / not listed' }).broker).toBe(null);
    expect(buildCardText({ ...MONTH, broker: '   ' }).broker).toBe(null);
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

describe('buildCardText: what is shown when % or R is missing', () => {
  const NO_PCT_NO_R = { pct: null, r: null };

  it('shows the P&L as the big number when there is neither % nor R, even with Show $ off', () => {
    const t = buildCardText({ ...POSITION, ...NO_PCT_NO_R, pnl_usd: -60 });
    expect(t.big).toEqual({ text: '-$60.00', tone: 'bad' });
    expect(t.bigSub).toBe(null);
    expect(t.money).toBe(null);
    expect(t.note).toBe(NO_BALANCE_NOTE);
  });

  it('does not print the amount twice when Show $ is on', () => {
    const t = buildCardText({ ...POSITION, ...NO_PCT_NO_R, pnl_usd: 1234 }, { showMoney: true });
    expect(t.big).toEqual({ text: '+$1,234.00', tone: 'good' });
    expect(t.money).toBe(null);
  });

  it('uses the account denomination for the money fallback', () => {
    const t = buildCardText({ ...DAY_NO_BALANCE, r: null, trades: [{ ...DAY_NO_BALANCE.trades[0], r: null }] });
    expect(t.big).toEqual({ text: '+¢30.00', tone: 'good' });
    expect(t.rows).toEqual([{ label: 'EURUSD Long', value: '+¢30.00', tone: 'good', money: null, muted: false }]);
  });

  it('shows R as the big number without a repeat under it when % is unknown', () => {
    const t = buildCardText({ ...POSITION, pct: null, r: -1.2 });
    expect(t.big).toEqual({ text: '-1.2R', tone: 'bad' });
    expect(t.bigSub).toBe(null);
  });

  it('leaves the R sub line out when % is known but R is not', () => {
    const t = buildCardText({ ...POSITION, r: null });
    expect(t.big).toEqual({ text: '-2.64%', tone: 'bad' });
    expect(t.bigSub).toBe(null);
    expect(t.note).toBe(null);
  });

  it('falls back row by row on a day: % first, then R, then the amount', () => {
    const t = buildCardText({
      ...DAY_NO_BALANCE,
      trade_count: 3, more_count: 1, more_pnl_usd: -4, more_r: null,
      trades: [
        { symbol: 'EURUSD', direction: 'buy', pnl_usd: 30, pct: null, r: 1.5 },
        { symbol: 'GBPUSD', direction: 'sell', pnl_usd: -10, pct: null, r: null },
      ],
    });
    expect(t.rows).toEqual([
      { label: 'EURUSD Long', value: '+1.5R', tone: 'good', money: null, muted: false },
      { label: 'GBPUSD Short', value: '-¢10.00', tone: 'bad', money: null, muted: false },
      { label: '+1 more', value: '-¢4.00', tone: 'bad', money: null, muted: true },
    ]);
  });

  it('keeps showing $ beside rows that show a % or an R', () => {
    const t = buildCardText({
      ...DAY_NO_BALANCE,
      trades: [
        { symbol: 'EURUSD', direction: 'buy', pnl_usd: 30, pct: null, r: 1.5 },
        { symbol: 'GBPUSD', direction: 'sell', pnl_usd: -10, pct: null, r: null },
      ],
    }, { showMoney: true });
    expect(t.rows.map((r) => r.money)).toEqual(['+¢30.00', null]);
  });

  it('leaves the R out of the month sub line when % is unknown or R is unknown', () => {
    expect(buildCardText({ ...MONTH, pct: null }).bigSub).toBe('56% win');
    expect(buildCardText({ ...MONTH, r: null }).bigSub).toBe('56% win');
    expect(buildCardText({ ...MONTH, r: null, win_rate: null }).bigSub).toBe(null);
    expect(buildCardText({ ...MONTH, pct: null, r: null }).big).toEqual({ text: '+$315.00', tone: 'good' });
  });
});

describe('buildCardText: tone follows the value that is shown', () => {
  it('is flat for a % that rounds to zero', () => {
    expect(buildCardText({ ...POSITION, pct: 0.003, pnl_usd: 5 }).big).toEqual({ text: '0.00%', tone: 'flat' });
    expect(buildCardText({ ...POSITION, pct: -0.004, pnl_usd: -5 }).big).toEqual({ text: '0.00%', tone: 'flat' });
  });

  it('is flat for an R that rounds to zero when R is the big number', () => {
    expect(buildCardText({ ...POSITION, pct: null, r: -0.04, pnl_usd: -3 }).big).toEqual({ text: '0.0R', tone: 'flat' });
    expect(buildCardText({ ...POSITION, pct: null, r: 0.04, pnl_usd: 3 }).big).toEqual({ text: '0.0R', tone: 'flat' });
  });

  it('is flat for money that rounds to zero, and shows it as zero', () => {
    const t = buildCardText({ ...POSITION, pct: null, r: null, pnl_usd: 0.004 });
    expect(t.big).toEqual({ text: '$0.00', tone: 'flat' });
  });

  it('is the sign of the shown % even when the P&L has the other sign', () => {
    const t = buildCardText({ ...POSITION, pct: 1.2, pnl_usd: -1 });
    expect(t.big.tone).toBe('good');
  });

  it('gives each day row the tone of the value shown on that row', () => {
    const t = buildCardText({
      ...DAY,
      trades: [
        { symbol: 'A', direction: 'buy', pnl_usd: 5, pct: 0.003, r: 0.2 },
        { symbol: 'B', direction: 'buy', pnl_usd: 5, pct: -0.4, r: 0.2 },
      ],
      more_count: 1, more_pnl_usd: -9, more_pct: 0.002, more_r: -1,
    });
    expect(t.rows.map((r) => [r.value, r.tone])).toEqual([
      ['0.00%', 'flat'],
      ['-0.40%', 'bad'],
      ['0.00%', 'flat'],
    ]);
  });

  it('uses the R tone for rows that show R, and the money tone for rows that show money', () => {
    const t = buildCardText({
      ...DAY_NO_BALANCE,
      trades: [
        { symbol: 'A', direction: 'buy', pnl_usd: 5, pct: null, r: -0.04 },
        { symbol: 'B', direction: 'buy', pnl_usd: -0.003, pct: null, r: null },
        { symbol: 'C', direction: 'buy', pnl_usd: 7, pct: null, r: null },
      ],
      more_count: 0,
    });
    expect(t.rows.map((r) => [r.value, r.tone])).toEqual([
      ['0.0R', 'flat'],
      ['¢0.00', 'flat'],
      ['+¢7.00', 'good'],
    ]);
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

describe('preferredAccountForTrades', () => {
  const A = { id: 'a', pnl_denomination: 'usd' };
  const B = { id: 'b', pnl_denomination: 'usd' };
  const C = { id: 'c', pnl_denomination: 'cent' };
  const accounts = [A, B, C];
  const trade = (account_id, pnl_usd) => ({ account_id, pnl_usd });

  it('picks the only account that traded', () => {
    expect(preferredAccountForTrades([trade('b', 5), trade('b', -2)], accounts)).toBe('b');
  });

  it('picks the account with the most trades, whatever the P&L', () => {
    const trades = [trade('a', 1), trade('a', 1), trade('b', 500)];
    expect(preferredAccountForTrades(trades, accounts)).toBe('a');
  });

  it('breaks a tie on trade count by the larger total |P&L|, losses included', () => {
    const trades = [trade('a', 10), trade('a', 10), trade('b', -300), trade('b', 50)];
    expect(preferredAccountForTrades(trades, accounts)).toBe('b');
  });

  it('compares P&L in dollars, so cents do not outweigh dollars', () => {
    // 300 cents is $3: account a's $5 is larger.
    expect(preferredAccountForTrades([trade('a', 5), trade('c', 300)], accounts)).toBe('a');
    // 900 cents is $9: now account c is larger.
    expect(preferredAccountForTrades([trade('a', 5), trade('c', 900)], accounts)).toBe('c');
  });

  it('is stable on a full tie: the lower id', () => {
    expect(preferredAccountForTrades([trade('b', 5), trade('a', 5)], accounts)).toBe('a');
    expect(preferredAccountForTrades([trade('a', 5), trade('b', 5)], accounts)).toBe('a');
  });

  it('counts only trades that carry an account_id, as the card itself does', () => {
    // Older trades have just an account name. The card query matches account_id only, so counting
    // them would open the card on an account that shows fewer trades than the day list.
    const legacy = { account: 'Live', pnl_usd: 100 };
    expect(preferredAccountForTrades([legacy, legacy, legacy, trade('b', 1)], accounts)).toBe('b');
    expect(preferredAccountForTrades([legacy, { account: 'Demo', account_id: null, pnl_usd: 5 }], accounts)).toBe(null);
  });

  it('ignores trades whose account is not one of the user\'s, and has no answer without any', () => {
    expect(preferredAccountForTrades([trade('zzz', 100), trade('b', 1)], accounts)).toBe('b');
    expect(preferredAccountForTrades([trade('zzz', 100)], accounts)).toBe(null);
    expect(preferredAccountForTrades([], accounts)).toBe(null);
    expect(preferredAccountForTrades(null, accounts)).toBe(null);
    expect(preferredAccountForTrades([trade('a', 1)], undefined)).toBe(null);
    expect(preferredAccountForTrades([trade('a', 1)], [])).toBe(null);
  });

  it('treats a missing P&L as zero', () => {
    expect(preferredAccountForTrades([trade('a', null), trade('b', 1)], accounts)).toBe('b');
  });
});

describe('weekly share card text', () => {
  it('formats week ranges and short day labels cleanly', () => {
    expect(weekRangeLong('2026-12-07', '2026-12-13')).toBe('7–13 Dec 2026');
    expect(weekRangeLong('2026-12-07', '2026-12-07')).toBe('7 Dec 2026');
    expect(weekRangeLong('2026-11-29', '2026-12-05')).toBe('29 Nov – 5 Dec 2026');
    expect(weekRangeLong('2026-12-28', '2027-01-03')).toBe('28 Dec 2026 – 3 Jan 2027');
    expect(dayShort('2026-12-07')).toBe('Mon, 7 Dec');
  });

  it('builds a weekly card with all 5 weekdays shown chronologically', () => {
    const week = {
      kind: 'week',
      display_name: 'Sokha',
      account_name: 'Mentor Account',
      denomination: 'usd',
      balance_before: 10000,
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      pnl_usd: 773.5,
      pct: 7.735,
      r: 4.2,
      trade_count: 18,
      win_rate: 0.6667,
      green_days: 4,
      red_days: 1,
      days: [
        { date: '2026-12-07', pnl_usd: 200, pct: 2, r: 1.1, trade_count: 4 },
        { date: '2026-12-08', pnl_usd: -50, pct: -0.5, r: -0.3, trade_count: 2 },
        { date: '2026-12-09', pnl_usd: 150, pct: 1.5, r: 0.8, trade_count: 3 },
        { date: '2026-12-10', pnl_usd: 300, pct: 3, r: 1.6, trade_count: 5 },
        { date: '2026-12-11', pnl_usd: 173.5, pct: 1.735, r: 1.0, trade_count: 4 },
      ],
    };
    const t = buildCardText(week, { showMoney: true });
    expect(t.heading).toBe('Weekly P&L');
    expect(t.subtitle).toBe('7–13 Dec 2026 · 18 trades · 67% win');
    expect(t.big).toEqual({ text: '+7.74%', tone: 'good' });
    expect(t.bigSub).toBe('+4.2R');
    expect(t.money).toBe('+$773.50');
    expect(t.rows).toHaveLength(5);
    expect(t.rows[0]).toEqual({ label: 'Mon, 7 Dec', value: '+2.00%', tone: 'good', money: '+$200.00', muted: false });
    expect(t.rows[1]).toEqual({ label: 'Tue, 8 Dec', value: '-0.50%', tone: 'bad', money: '-$50.00', muted: false });
    expect(t.rows[4]).toEqual({ label: 'Fri, 11 Dec', value: '+1.74%', tone: 'good', money: '+$173.50', muted: false });
  });

  it('caps a 7-day crypto week to 4 days plus a "+N more days" summary row', () => {
    const week = {
      kind: 'week',
      display_name: 'Sokha',
      denomination: 'usd',
      balance_before: 1000,
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      pnl_usd: 70,
      pct: 7,
      r: 3.5,
      trade_count: 7,
      win_rate: 1,
      days: [
        { date: '2026-12-07', pnl_usd: 10, pct: 1, r: 0.5 },
        { date: '2026-12-08', pnl_usd: 10, pct: 1, r: 0.5 },
        { date: '2026-12-09', pnl_usd: 10, pct: 1, r: 0.5 },
        { date: '2026-12-10', pnl_usd: 10, pct: 1, r: 0.5 },
        { date: '2026-12-11', pnl_usd: 10, pct: 1, r: 0.5 },
        { date: '2026-12-12', pnl_usd: 10, pct: 1, r: 0.5 },
        { date: '2026-12-13', pnl_usd: 10, pct: 1, r: 0.5 },
      ],
    };
    const t = buildCardText(week, { showMoney: true });
    expect(t.rows).toHaveLength(5);
    expect(t.rows[4]).toEqual({
      label: '+3 more days',
      value: '+3.00%',
      tone: 'good',
      money: '+$30.00',
      muted: true,
    });
  });
});
