import { fmtPnlStrict, toUsdPnl } from '../../../lib/format';

/** Display text for one share card, built from get_my_share_card data. Pure: no DOM, no React. */

export const SITE_LABEL = 'finhubkh.com';
export const NO_BALANCE_NOTE = 'Add a starting balance to show %';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function hasNum(v) {
  return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function parseIsoDate(ds) {
  const [y, m, d] = String(ds).slice(0, 10).split('-').map(Number);
  return { y, m, d };
}

/** 'good' | 'bad' | 'flat' by sign. */
export function toneOf(v) {
  const n = num(v);
  if (n > 0) return 'good';
  if (n < 0) return 'bad';
  return 'flat';
}

/** 2.4 → "+2.40%". Input is already a percent. */
export function fmtPct(v) {
  const n = num(v);
  const abs = Math.abs(n).toFixed(2);
  if (abs === '0.00') return '0.00%';
  return `${n > 0 ? '+' : '-'}${abs}%`;
}

/** 2.06 → "+2.1R". */
export function fmtRShort(v) {
  const n = num(v);
  const abs = Math.abs(n).toFixed(1);
  if (abs === '0.0') return '0.0R';
  return `${n > 0 ? '+' : '-'}${abs}R`;
}

export function sideLabel(direction) {
  const d = String(direction || '').trim().toLowerCase();
  if (d === 'buy' || d === 'long') return 'Long';
  if (d === 'sell' || d === 'short') return 'Short';
  return null;
}

/** "3h 12m", "45m", "2d 4h"; null when a time is missing or the order is wrong. */
export function heldLabel(openIso, closeIso) {
  if (!openIso || !closeIso) return null;
  const ms = new Date(closeIso).getTime() - new Date(openIso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.round(ms / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** "2026-11-10" → "Tue, 10 Nov 2026" (calendar date, no time-zone shift). */
export function dayLong(ds) {
  const { y, m, d } = parseIsoDate(ds);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DOW[dow]}, ${d} ${MON_SHORT[m - 1]} ${y}`;
}

/** "2026-11-10" → "Tue, 10 Nov" (compact daily row label for weekly cards). */
export function dayShort(ds) {
  const { y, m, d } = parseIsoDate(ds);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DOW[dow]}, ${d} ${MON_SHORT[m - 1]}`;
}

/** "2026-12-07", "2026-12-13" → "7–13 Dec 2026" (handles single day and cross-month/year ranges). */
export function weekRangeLong(startIso, endIso) {
  if (!startIso) return null;
  const s = parseIsoDate(startIso);
  if (!endIso || startIso === endIso) return `${s.d} ${MON_SHORT[s.m - 1]} ${s.y}`;
  const e = parseIsoDate(endIso);
  if (s.y === e.y && s.m === e.m) return `${s.d}–${e.d} ${MON_SHORT[s.m - 1]} ${s.y}`;
  if (s.y === e.y) return `${s.d} ${MON_SHORT[s.m - 1]} – ${e.d} ${MON_SHORT[e.m - 1]} ${s.y}`;
  return `${s.d} ${MON_SHORT[s.m - 1]} ${s.y} – ${e.d} ${MON_SHORT[e.m - 1]} ${e.y}`;
}

export function monthLong(ds) {
  const { y, m } = parseIsoDate(ds);
  return `${MONTHS[m - 1]} ${y}`;
}

/** "Closed 20 Nov 2026 · 21:00" in local time, or just the trade date when there is no close time. */
export function closedLabel(closeIso, tradeDate) {
  if (closeIso) {
    const t = new Date(closeIso);
    if (Number.isFinite(t.getTime())) {
      const hh = String(t.getHours()).padStart(2, '0');
      const mm = String(t.getMinutes()).padStart(2, '0');
      return `Closed ${t.getDate()} ${MON_SHORT[t.getMonth()]} ${t.getFullYear()} · ${hh}:${mm}`;
    }
  }
  if (tradeDate) {
    const { y, m, d } = parseIsoDate(tradeDate);
    return `Closed ${d} ${MON_SHORT[m - 1]} ${y}`;
  }
  return null;
}

export function fmtPrice(v) {
  if (!hasNum(v)) return null;
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 5 });
}

function winText(rate) {
  return hasNum(rate) ? `${Math.round(Number(rate) * 100)}%` : null;
}

/** Sign of a value after it is rounded the way it is shown, so a shown zero is 'flat' (white). */
function toneOfShown(v, decimals) {
  return toneOf(Number(num(v).toFixed(decimals)));
}

/** The amount with its currency symbol; rounded to cents first so a shown zero has no sign. */
function fmtMoney(v, denom) {
  return fmtPnlStrict(Number(num(v).toFixed(2)), denom, { group: true });
}

/**
 * The one figure a card or row leads with, as { text, tone, kind }:
 * the % when the balance is known, else the R multiple, else the P&L amount itself.
 * The tone is the sign of that shown figure, not of the P&L.
 */
function leadValue({ pct, r, pnl, denom, usePct = true }) {
  if (usePct && hasNum(pct)) return { text: fmtPct(pct), tone: toneOfShown(pct, 2), kind: 'pct' };
  if (hasNum(r)) return { text: fmtRShort(r), tone: toneOfShown(r, 1), kind: 'r' };
  return { text: fmtMoney(pnl, denom), tone: toneOfShown(pnl, 2), kind: 'money' };
}

/** Monday-first month grid: leading { blank: true } cells, then { day, level } (level null = no trades). */
export function heatmapCells(monthIso, days) {
  const { y, m } = parseIsoDate(monthIso);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const levels = new Map((days || []).map((d) => [String(d.date).slice(0, 10), num(d.level)]));
  const cells = Array.from({ length: lead }, () => ({ blank: true }));
  for (let d = 1; d <= count; d += 1) {
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, level: levels.has(key) ? levels.get(key) : null });
  }
  return cells;
}

/** The account a day/month card opens on: the requested one, else the default, else the first. */
export function initialAccountId(accounts, requestedId) {
  const list = accounts || [];
  if (requestedId && list.some((a) => a.id === requestedId)) return requestedId;
  return (list.find((a) => a.is_default) || list[0])?.id || null;
}

/**
 * The account a day card should open on in the all-accounts view: the one with the most of the
 * day's trades, ties broken by the larger total |P&L| (in dollars, so cent accounts compare fairly),
 * then by the lower id so the answer never depends on row order.
 * Counts only trades that carry an `account_id` of one of `accounts`, exactly what the card's own
 * query matches: an older trade known only by an account name is not counted, so the card never
 * opens on an account that shows fewer trades than the day list. Null when no trade qualifies.
 */
export function preferredAccountForTrades(trades, accounts) {
  const byId = new Map((accounts || []).map((a) => [a.id, a]));
  const stats = new Map();
  for (const trade of trades || []) {
    const account = trade?.account_id ? byId.get(trade.account_id) : null;
    if (!account) continue;
    const entry = stats.get(account.id) || { id: account.id, count: 0, abs: 0 };
    entry.count += 1;
    entry.abs += Math.abs(toUsdPnl(trade.pnl_usd, account.pnl_denomination));
    stats.set(account.id, entry);
  }
  let best = null;
  for (const entry of stats.values()) {
    if (
      !best
      || entry.count > best.count
      || (entry.count === best.count && (entry.abs > best.abs
        || (entry.abs === best.abs && String(entry.id) < String(best.id))))
    ) {
      best = entry;
    }
  }
  return best ? best.id : null;
}

function cleanBroker(v) {
  const s = String(v || '').trim();
  if (!s || /^other\b/i.test(s)) return null;
  return s;
}

/**
 * options: { showMoney = false, showName = true, showBroker = true }.
 * Returns { kind, heading, side, subtitle, big: { text, tone }, bigSub, money, stats: [{ label, value }],
 *           rows: [{ label, value, tone, money, muted }], heat, broker, name, site, note }.
 */
export function buildCardText(data, { showMoney = false, showName = true, showBroker = true } = {}) {
  const denom = data.denomination || 'usd';
  const hasPct = hasNum(data.pct);
  const hasR = hasNum(data.r);
  const money = (v) => (showMoney ? fmtMoney(v, denom) : null);
  const lead = leadValue({ pct: data.pct, r: data.r, pnl: data.pnl_usd, denom });
  const base = {
    kind: data.kind,
    side: null,
    subtitle: null,
    big: { text: lead.text, tone: lead.tone },
    // The R line only backs up a % headline; the amount line would repeat the big number.
    bigSub: hasPct && hasR ? fmtRShort(data.r) : null,
    money: lead.kind === 'money' ? null : money(data.pnl_usd),
    stats: [],
    rows: [],
    heat: null,
    broker: showBroker ? cleanBroker(data.broker) : null,
    name: showName && data.display_name ? data.display_name : null,
    site: SITE_LABEL,
    note: hasPct ? null : NO_BALANCE_NOTE,
  };

  if (data.kind === 'position') {
    const stats = [
      ['Entry', fmtPrice(data.entry_price)],
      ['Exit', fmtPrice(data.exit_price)],
      ['Held', heldLabel(data.open_time, data.close_time)],
      ['Account', data.account_name || null],
    ]
      .filter(([, value]) => value)
      .map(([label, value]) => ({ label, value }));
    return {
      ...base,
      heading: data.symbol || 'Trade',
      side: sideLabel(data.direction),
      subtitle: closedLabel(data.close_time, data.trade_date),
      stats,
    };
  }

  if (data.kind === 'day') {
    const count = num(data.trade_count);
    const win = winText(data.win_rate);
    // A row leads with the same kind of figure as the card does, and always has something to show.
    const row = (label, v, muted) => {
      const shown = leadValue({ pct: v.pct, r: v.r, pnl: v.pnl_usd, denom, usePct: hasPct });
      return {
        label,
        value: shown.text,
        tone: shown.tone,
        money: shown.kind === 'money' ? null : money(v.pnl_usd),
        muted,
      };
    };
    const rows = (data.trades || []).map((t) => (
      row([t.symbol || 'Trade', sideLabel(t.direction)].filter(Boolean).join(' '), t, false)
    ));
    if (num(data.more_count) > 0) {
      rows.push(row(`+${num(data.more_count)} more`, {
        pct: data.more_pct, r: data.more_r, pnl_usd: data.more_pnl_usd,
      }, true));
    }
    return {
      ...base,
      heading: 'Daily P&L',
      subtitle: [dayLong(data.date), plural(count, 'trade'), win && `${win} win`].filter(Boolean).join(' · '),
      rows,
    };
  }

  if (data.kind === 'week') {
    const count = num(data.trade_count);
    const win = winText(data.win_rate);
    const row = (label, v, muted) => {
      const shown = leadValue({ pct: v.pct, r: v.r, pnl: v.pnl_usd, denom, usePct: hasPct });
      return {
        label,
        value: shown.text,
        tone: shown.tone,
        money: shown.kind === 'money' ? null : money(v.pnl_usd),
        muted,
      };
    };
    const days = data.days || [];
    const maxVisible = days.length > 5 ? 4 : 5;
    const rows = days.slice(0, maxVisible).map((d) => row(dayShort(d.date), d, false));
    if (days.length > maxVisible) {
      const rest = days.slice(maxVisible);
      const restPnl = rest.reduce((sum, d) => sum + num(d.pnl_usd), 0);
      const restPct = hasPct && rest.every((d) => hasNum(d.pct))
        ? rest.reduce((sum, d) => sum + num(d.pct), 0)
        : null;
      const restR = rest.every((d) => hasNum(d.r))
        ? rest.reduce((sum, d) => sum + num(d.r), 0)
        : null;
      rows.push(row(`+${plural(rest.length, 'more day')}`, {
        pct: restPct, r: restR, pnl_usd: restPnl,
      }, true));
    }
    return {
      ...base,
      heading: 'Weekly P&L',
      subtitle: [
        weekRangeLong(data.week_start, data.week_end),
        plural(count, 'trade'),
        win && `${win} win`,
      ].filter(Boolean).join(' · '),
      rows,
    };
  }

  // month: R and win rate sit under the big number; the heatmap fills the body.
  const win = winText(data.win_rate);
  const sub = [hasPct && hasR ? fmtRShort(data.r) : null, win && `${win} win`].filter(Boolean).join(' · ');
  return {
    ...base,
    heading: monthLong(data.month),
    subtitle: `${plural(num(data.green_days), 'green day')} · ${plural(num(data.red_days), 'red day')}`,
    bigSub: sub || null,
    heat: heatmapCells(data.month, data.days),
  };
}
