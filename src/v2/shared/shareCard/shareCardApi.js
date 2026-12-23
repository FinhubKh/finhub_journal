import { SUPABASE_URL, authFetch, authHeaders, getToken } from '../../../api/auth';
import { responseError } from '../../../lib/rpcError';

async function callShareCardRpc({ kind, accountId = null, date = null, tradeId = null }) {
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/rpc/get_my_share_card`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ p_kind: kind, p_account_id: accountId, p_date: date, p_trade_id: tradeId }),
  });
  if (!res.ok) {
    // Friendly message for the UI; the server's own message rides along as the cause for debugging.
    const cause = await responseError(res);
    throw new Error("Couldn't load this card", { cause });
  }
  return res.json();
}

function round4(n) {
  return Number(Number(n).toFixed(4));
}

function enumerateIsoDatesAfter(startIso, endIso) {
  const out = [];
  const [sy, sm, sd] = String(startIso).slice(0, 10).split('-').map(Number);
  const [ey, em, ed] = String(endIso).slice(0, 10).split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd + 1));
  const last = new Date(Date.UTC(ey, em - 1, ed));
  while (cur <= last && out.length < 7) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    out.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function positiveBalance(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Pure aggregator that combines per-day share card RPC responses across [startDate..endDate]
 * using the exact week-start balance_before from `startDayCard` (or the earliest funded active
 * day when the account was first deposited mid-week).
 */
export function aggregateWeekCard({ startDate, endDate, startDayCard, dayCards = [] }) {
  const byDate = new Map();
  for (const card of [startDayCard, ...dayCards]) {
    if (!card?.date) continue;
    const ds = String(card.date).slice(0, 10);
    if (ds < startDate || ds > endDate) continue;
    if (Number(card.trade_count) > 0) byDate.set(ds, card);
  }

  const active = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, card]) => card);

  const balanceBefore = positiveBalance(startDayCard?.balance_before)
    ?? active.map((c) => positiveBalance(c?.balance_before)).find((b) => b != null)
    ?? null;

  let pnlSum = 0;
  let tradeCount = 0;
  let wins = 0;
  let greenDays = 0;
  let redDays = 0;
  let allHaveR = active.length > 0;
  let rSum = 0;

  const days = active.map((c) => {
    const dayPnl = Number(c.pnl_usd) || 0;
    const dayTrades = Number(c.trade_count) || 0;
    const dayWinRate = Number(c.win_rate);
    const hasDayR = c.r != null && c.r !== '' && Number.isFinite(Number(c.r));
    const dayR = hasDayR ? Number(c.r) : null;

    pnlSum += dayPnl;
    tradeCount += dayTrades;
    if (Number.isFinite(dayWinRate) && dayTrades > 0) wins += Math.round(dayWinRate * dayTrades);
    if (dayPnl > 0) greenDays += 1;
    else if (dayPnl < 0) redDays += 1;
    if (hasDayR) rSum += dayR;
    else allHaveR = false;

    return {
      date: String(c.date).slice(0, 10),
      pnl_usd: round4(dayPnl),
      pct: balanceBefore != null ? round4((dayPnl / balanceBefore) * 100) : null,
      r: dayR != null ? round4(dayR) : null,
      trade_count: dayTrades,
    };
  });

  const pnlTotal = round4(pnlSum);

  return {
    kind: 'week',
    display_name: startDayCard?.display_name ?? null,
    account_name: startDayCard?.account_name ?? null,
    broker: startDayCard?.broker ?? null,
    denomination: startDayCard?.denomination === 'cent' ? 'cent' : 'usd',
    balance_before: balanceBefore,
    week_start: startDate,
    week_end: endDate,
    pnl_usd: pnlTotal,
    pct: balanceBefore != null ? round4((pnlTotal / balanceBefore) * 100) : null,
    r: allHaveR ? round4(rSum) : null,
    trade_count: tradeCount,
    win_rate: tradeCount > 0 ? round4(Math.min(tradeCount, Math.max(0, wins)) / tradeCount) : null,
    green_days: greenDays,
    red_days: redDays,
    days,
  };
}

/**
 * get_my_share_card.
 * kind: 'position' (tradeId) | 'day' | 'month' (accountId + date) | 'week' (accountId + date + endDate).
 */
export async function fetchShareCard({ kind, accountId = null, date = null, endDate = null, tradeId = null }) {
  if (kind !== 'week') {
    return callShareCardRpc({ kind, accountId, date, tradeId });
  }

  const startDate = String(date).slice(0, 10);
  const resolvedEnd = String(endDate || date).slice(0, 10);
  const sameMonth = startDate.slice(0, 7) === resolvedEnd.slice(0, 7);

  if (sameMonth) {
    const [monthCard, startDayCard] = await Promise.all([
      callShareCardRpc({ kind: 'month', accountId, date: startDate }),
      callShareCardRpc({ kind: 'day', accountId, date: startDate }),
    ]);
    const otherDates = (monthCard?.days || [])
      .map((d) => String(d.date).slice(0, 10))
      .filter((ds) => ds > startDate && ds <= resolvedEnd);
    const otherCards = otherDates.length > 0
      ? await Promise.all(otherDates.map((ds) => callShareCardRpc({ kind: 'day', accountId, date: ds })))
      : [];
    return aggregateWeekCard({
      startDate,
      endDate: resolvedEnd,
      startDayCard,
      dayCards: otherCards,
    });
  }

  const remainingDates = enumerateIsoDatesAfter(startDate, resolvedEnd);
  const [startDayCard, ...otherCards] = await Promise.all([
    callShareCardRpc({ kind: 'day', accountId, date: startDate }),
    ...remainingDates.map((ds) => callShareCardRpc({ kind: 'day', accountId, date: ds })),
  ]);
  return aggregateWeekCard({
    startDate,
    endDate: resolvedEnd,
    startDayCard,
    dayCards: otherCards,
  });
}
