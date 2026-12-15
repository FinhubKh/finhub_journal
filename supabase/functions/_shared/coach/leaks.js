/**
 * Deterministic behavioral leak & high-impact news collision detectors for AI Advisor.
 * Pure functions — zero network/DB calls, fully unit-tested in Vitest.
 */
import { clusterPositions, tradeTimeKey } from './stats.js';

export const REVENGE_WINDOW_MINUTES = 10;
export const OVERTRADING_THRESHOLD = 3;
export const LOT_SPIKE_MULTIPLE = 1.5;
export const HOLD_ASYMMETRY_RATIO = 1.8;
export const NEWS_WINDOW_MINUTES = 15;

const MAJOR_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD'];
const USD_LINKED_PREFIXES = ['XAU', 'XAG', 'GOLD', 'SILVER', 'NAS', 'US30', 'US100', 'USTEC', 'US500', 'SPX', 'NDX', 'DJ30', 'WS30', 'BTC', 'ETH', 'WTI', 'USOIL', 'OIL'];

function round(n, digits = 2) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

function parseMs(value) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function money(n) {
  const v = round(n, 2);
  return `${v < 0 ? '-' : '+'}$${Math.abs(v).toFixed(2)}`;
}

/** Currencies affected by a trading symbol (e.g. XAUUSD -> [USD], EURJPY -> [EUR, JPY]). */
export function currenciesForSymbol(symbol) {
  const clean = String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return [];
  const found = new Set();
  for (const ccy of MAJOR_CURRENCIES) {
    if (clean.includes(ccy)) found.add(ccy);
  }
  for (const prefix of USD_LINKED_PREFIXES) {
    if (clean.startsWith(prefix)) {
      found.add('USD');
      break;
    }
  }
  return [...found];
}

function detectRevengeAndLotSpikes(sortedTrades) {
  const revengeIds = [];
  let revengePnl = 0;
  let revengeOversized = 0;

  const spikeIds = [];
  let spikePnl = 0;
  let maxMultiple = 0;

  for (let i = 1; i < sortedTrades.length; i += 1) {
    const prev = sortedTrades[i - 1];
    const curr = sortedTrades[i];
    if (prev.result !== 'loss') continue;

    const prevLot = Number(prev.lot_size) || 0;
    const currLot = Number(curr.lot_size) || 0;
    const lotMultiple = prevLot > 0 && currLot > 0 ? currLot / prevLot : 0;
    const isLotSpike = lotMultiple >= LOT_SPIKE_MULTIPLE;

    if (isLotSpike) {
      spikeIds.push(curr.id);
      spikePnl += Number(curr.pnl_usd) || 0;
      if (lotMultiple > maxMultiple) maxMultiple = lotMultiple;
    }

    const prevCloseMs = parseMs(prev.close_time);
    const currOpenMs = parseMs(curr.open_time);
    if (prevCloseMs != null && currOpenMs != null) {
      const gapMin = (currOpenMs - prevCloseMs) / 60_000;
      if (gapMin >= 0 && gapMin <= REVENGE_WINDOW_MINUTES) {
        revengeIds.push(curr.id);
        revengePnl += Number(curr.pnl_usd) || 0;
        if (isLotSpike) revengeOversized += 1;
      }
    }
  }

  return {
    revenge_trades: revengeIds.length
      ? {
          count: revengeIds.length,
          pnl: round(revengePnl),
          oversized_count: revengeOversized,
          trade_ids: revengeIds.slice(0, 10),
        }
      : null,
    lot_spikes: spikeIds.length
      ? {
          count: spikeIds.length,
          pnl: round(spikePnl),
          max_multiple: round(maxMultiple, 1),
          trade_ids: spikeIds.slice(0, 10),
        }
      : null,
  };
}

function detectOvertrading(sortedTrades) {
  const byDay = new Map();
  for (const t of sortedTrades) {
    const day = String(t.date || '').slice(0, 10);
    if (!day) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(t);
  }

  let firstTrades = 0;
  let firstWins = 0;
  let firstPnl = 0;
  let afterTrades = 0;
  let afterWins = 0;
  let afterPnl = 0;
  let highVolDays = 0;

  for (const dayTrades of byDay.values()) {
    if (dayTrades.length <= OVERTRADING_THRESHOLD) continue;
    highVolDays += 1;
    dayTrades.forEach((t, idx) => {
      const pnl = Number(t.pnl_usd) || 0;
      const win = t.result === 'win' ? 1 : 0;
      if (idx < OVERTRADING_THRESHOLD) {
        firstTrades += 1;
        firstWins += win;
        firstPnl += pnl;
      } else {
        afterTrades += 1;
        afterWins += win;
        afterPnl += pnl;
      }
    });
  }

  if (afterTrades === 0) return null;
  return {
    high_volume_days: highVolDays,
    threshold: OVERTRADING_THRESHOLD,
    first_bucket: {
      trades: firstTrades,
      pnl: round(firstPnl),
      win_rate: firstTrades ? round((firstWins / firstTrades) * 100, 1) : 0,
    },
    after_bucket: {
      trades: afterTrades,
      pnl: round(afterPnl),
      win_rate: afterTrades ? round((afterWins / afterTrades) * 100, 1) : 0,
    },
    is_drag: afterPnl < 0,
  };
}

function detectHoldTimeAsymmetry(sortedTrades) {
  const winMins = [];
  const lossMins = [];
  for (const t of sortedTrades) {
    const openMs = parseMs(t.open_time);
    const closeMs = parseMs(t.close_time);
    if (openMs == null || closeMs == null || closeMs <= openMs) continue;
    const mins = (closeMs - openMs) / 60_000;
    // Ignore multi-week outliers (>30 days) that distort averages
    if (mins > 43_200) continue;
    if (t.result === 'win') winMins.push(mins);
    else if (t.result === 'loss') lossMins.push(mins);
  }
  if (winMins.length < 2 || lossMins.length < 2) return null;
  const avgWin = winMins.reduce((s, x) => s + x, 0) / winMins.length;
  const avgLoss = lossMins.reduce((s, x) => s + x, 0) / lossMins.length;
  if (avgWin <= 0) return null;
  const ratio = avgLoss / avgWin;
  return {
    avg_win_min: round(avgWin, 1),
    avg_loss_min: round(avgLoss, 1),
    ratio: round(ratio, 2),
    sample_wins: winMins.length,
    sample_losses: lossMins.length,
    is_asymmetric: ratio >= HOLD_ASYMMETRY_RATIO,
  };
}

function detectNewsCollisions(sortedTrades, economicEvents) {
  const highEvents = (Array.isArray(economicEvents) ? economicEvents : [])
    .filter((ev) => String(ev?.impact || '').toLowerCase() === 'high' && !ev.all_day)
    .map((ev) => ({
      title: String(ev.title || '').trim(),
      currency: String(ev.currency || '').toUpperCase(),
      startsMs: parseMs(ev.starts_at),
    }))
    .filter((ev) => ev.title && ev.currency && ev.startsMs != null);

  if (!highEvents.length) return null;

  const windowMs = NEWS_WINDOW_MINUTES * 60_000;
  let count = 0;
  let wins = 0;
  let losses = 0;
  let pnl = 0;
  const byEvent = new Map();

  for (const t of sortedTrades) {
    const openMs = parseMs(t.open_time);
    if (openMs == null) continue;
    const ccys = currenciesForSymbol(t.symbol);
    if (!ccys.length) continue;

    let nearest = null;
    let bestDiff = Infinity;
    for (const ev of highEvents) {
      if (!ccys.includes(ev.currency)) continue;
      const diff = Math.abs(openMs - ev.startsMs);
      if (diff <= windowMs && diff < bestDiff) {
        bestDiff = diff;
        nearest = ev;
      }
    }
    if (!nearest) continue;

    count += 1;
    const tPnl = Number(t.pnl_usd) || 0;
    pnl += tPnl;
    if (t.result === 'win') wins += 1;
    else if (t.result === 'loss') losses += 1;

    const key = `${nearest.currency}:${nearest.title}`;
    const entry = byEvent.get(key) || { currency: nearest.currency, title: nearest.title, count: 0, pnl: 0 };
    entry.count += 1;
    entry.pnl += tPnl;
    byEvent.set(key, entry);
  }

  if (count === 0) return null;
  const events = [...byEvent.values()]
    .map((e) => ({ ...e, pnl: round(e.pnl) }))
    .sort((a, b) => a.pnl - b.pnl)
    .slice(0, 4);

  return {
    window_minutes: NEWS_WINDOW_MINUTES,
    count,
    wins,
    losses,
    pnl: round(pnl),
    events,
  };
}

function formatDurationMin(mins) {
  if (mins >= 120) return `${round(mins / 60, 1)}h`;
  return `${Math.round(mins)}m`;
}

/**
 * Compute all deterministic behavioral leaks for a period's trades (+ optional high-impact calendar events).
 * Returns null if there are too few trades or nothing notable to report.
 */
export function detectBehavioralLeaks(trades, economicEvents = []) {
  const list = Array.isArray(trades) ? trades : [];
  if (!list.length) return null;

  const sorted = [...list].sort((a, b) => {
    const ka = String(a.open_time || tradeTimeKey(a));
    const kb = String(b.open_time || tradeTimeKey(b));
    return ka.localeCompare(kb);
  });

  const positions = clusterPositions(sorted);
  const { revenge_trades, lot_spikes } = detectRevengeAndLotSpikes(positions);
  const overtrading = detectOvertrading(positions);
  const hold_time = detectHoldTimeAsymmetry(sorted);
  const news_collisions = detectNewsCollisions(sorted, economicEvents);

  const alerts = [];
  if (revenge_trades && (revenge_trades.pnl < 0 || revenge_trades.count >= 2)) {
    alerts.push({
      kind: 'revenge',
      tone: revenge_trades.pnl < 0 ? 'bad' : 'warn',
      label: `Revenge entries (≤${REVENGE_WINDOW_MINUTES}m): ${revenge_trades.count} (${money(revenge_trades.pnl)})`,
    });
  }
  if (overtrading?.is_drag) {
    alerts.push({
      kind: 'overtrading',
      tone: 'bad',
      label: `After trade #${OVERTRADING_THRESHOLD}: ${overtrading.after_bucket.trades} trades (${money(overtrading.after_bucket.pnl)})`,
    });
  }
  if (lot_spikes && (lot_spikes.pnl < 0 || lot_spikes.count >= 2)) {
    alerts.push({
      kind: 'lot_spike',
      tone: lot_spikes.pnl < 0 ? 'bad' : 'warn',
      label: `Post-loss size spikes (up to ${lot_spikes.max_multiple}x): ${lot_spikes.count} (${money(lot_spikes.pnl)})`,
    });
  }
  if (hold_time?.is_asymmetric) {
    alerts.push({
      kind: 'hold_time',
      tone: 'warn',
      label: `Losers held ${hold_time.ratio}x longer (${formatDurationMin(hold_time.avg_loss_min)} vs ${formatDurationMin(hold_time.avg_win_min)})`,
    });
  }
  if (news_collisions && (news_collisions.pnl < 0 || news_collisions.losses > 0)) {
    const top = news_collisions.events[0];
    alerts.push({
      kind: 'news',
      tone: news_collisions.pnl < 0 ? 'bad' : 'warn',
      label: `High-impact news (±${NEWS_WINDOW_MINUTES}m): ${news_collisions.count} trades (${money(news_collisions.pnl)})${top ? ` · ${top.currency} ${top.title}` : ''}`,
    });
  }

  if (!revenge_trades && !lot_spikes && !overtrading && !hold_time && !news_collisions) {
    return null;
  }

  return {
    revenge_trades,
    overtrading,
    lot_spikes,
    hold_time,
    news_collisions,
    alerts: alerts.slice(0, 4),
  };
}
