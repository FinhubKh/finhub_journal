import { fmtPnlStrict } from '../../../lib/format';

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
 * options: { showMoney = false, showName = true }.
 * Returns { kind, heading, side, subtitle, big: { text, tone }, bigSub, money, stats: [{ label, value }],
 *           rows: [{ label, value, tone, money, muted }], heat, name, site, note }.
 */
export function buildCardText(data, { showMoney = false, showName = true } = {}) {
  const denom = data.denomination || 'usd';
  const hasPct = hasNum(data.pct);
  const money = (v) => (showMoney ? fmtPnlStrict(num(v), denom, { group: true }) : null);
  const base = {
    kind: data.kind,
    side: null,
    subtitle: null,
    big: hasPct
      ? { text: fmtPct(data.pct), tone: toneOf(data.pct) }
      : { text: fmtRShort(data.r), tone: toneOf(data.r) },
    bigSub: hasPct ? fmtRShort(data.r) : null,
    money: money(data.pnl_usd),
    stats: [],
    rows: [],
    heat: null,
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
    const rows = (data.trades || []).map((t) => ({
      label: [t.symbol || 'Trade', sideLabel(t.direction)].filter(Boolean).join(' '),
      value: hasPct ? fmtPct(t.pct) : fmtRShort(t.r),
      tone: toneOf(t.pnl_usd),
      money: money(t.pnl_usd),
      muted: false,
    }));
    if (num(data.more_count) > 0) {
      rows.push({
        label: `+${num(data.more_count)} more`,
        value: hasPct ? fmtPct(data.more_pct) : fmtRShort(data.more_r),
        tone: toneOf(data.more_pnl_usd),
        money: money(data.more_pnl_usd),
        muted: true,
      });
    }
    return {
      ...base,
      heading: 'Daily P&L',
      subtitle: [dayLong(data.date), plural(count, 'trade'), win && `${win} win`].filter(Boolean).join(' · '),
      rows,
    };
  }

  // month: R and win rate sit under the big number; the heatmap fills the body.
  const win = winText(data.win_rate);
  const sub = [hasPct ? fmtRShort(data.r) : null, win && `${win} win`].filter(Boolean).join(' · ');
  return {
    ...base,
    heading: monthLong(data.month),
    subtitle: `${plural(num(data.green_days), 'green day')} · ${plural(num(data.red_days), 'red day')}`,
    bigSub: sub || null,
    heat: heatmapCells(data.month, data.days),
  };
}
