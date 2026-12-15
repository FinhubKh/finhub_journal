/**
 * Deterministic Edge Playbook, Multi-Period Audit, What-If Simulator, Prop Readiness,
 * and Pre-Session Game Plan engine for FinHubKh AI Advisor.
 * Pure functions — zero DB/network calls, fully unit-tested in Vitest.
 */
import { addDaysIso } from './dates.js';
import {
  currenciesForSymbol,
  detectBehavioralLeaks,
  NEWS_WINDOW_MINUTES,
  OVERTRADING_THRESHOLD,
  REVENGE_WINDOW_MINUTES,
} from './leaks.js';
import { buildPerformanceSummary, clusterPositions, tradeTimeKey } from './stats.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EDGE_MIN_TRADES = 3;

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

function formatLocalHHMM(ms, timeZone) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone || 'Asia/Phnom_Penh',
        hourCycle: 'h23',
        hour: '2-digit',
        minute: '2-digit',
      })
        .formatToParts(new Date(ms))
        .map((p) => [p.type, p.value]),
    );
    return `${String(Number(parts.hour) % 24).padStart(2, '0')}:${parts.minute}`;
  } catch {
    return new Date(ms).toISOString().slice(11, 16);
  }
}

/** Resolve date bounds [from, to] for a Playbook/Audit range key. */
export function resolveAuditRange(rangeKey, todayIso) {
  const key = String(rangeKey || '90d').toLowerCase();
  if (key === '30d') {
    return { key: '30d', label: 'Last 30 days', from: addDaysIso(todayIso, -29), to: todayIso };
  }
  if (key === 'month') {
    return { key: 'month', label: 'This month', from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
  }
  if (key === 'all') {
    return { key: 'all', label: 'All time', from: '2000-01-01', to: todayIso };
  }
  return { key: '90d', label: 'Last 90 days', from: addDaysIso(todayIso, -89), to: todayIso };
}

function summarizeSet(list) {
  const trades = list.length;
  const wins = list.filter((t) => t.result === 'win').length;
  const pnl = list.reduce((s, t) => s + (Number(t.pnl_usd) || 0), 0);
  return {
    trades,
    wins,
    win_rate: trades ? round((wins / trades) * 100, 1) : 0,
    pnl: round(pnl),
  };
}

function buildEdgeMatrix(trades) {
  const map = new Map();
  for (const t of trades) {
    const symbol = String(t.symbol || 'Unknown').trim() || 'Unknown';
    const session = String(t.session || 'Any').trim() || 'Any';
    const direction = String(t.direction || 'any').trim().toLowerCase() || 'any';
    const key = `${symbol}|${session}|${direction}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        symbol,
        session,
        direction,
        label: `${symbol} · ${session} · ${direction.toUpperCase()}`,
        trades: 0,
        wins: 0,
        losses: 0,
        pnl: 0,
        r: 0,
      });
    }
    const b = map.get(key);
    b.trades += 1;
    if (t.result === 'win') b.wins += 1;
    else if (t.result === 'loss') b.losses += 1;
    b.pnl += Number(t.pnl_usd) || 0;
    b.r += Number(t.r_value) || 0;
  }

  const all = [...map.values()].map((b) => ({
    key: b.key,
    label: b.label,
    symbol: b.symbol,
    session: b.session,
    direction: b.direction,
    trades: b.trades,
    wins: b.wins,
    losses: b.losses,
    win_rate: b.trades ? round((b.wins / b.trades) * 100, 1) : 0,
    pnl: round(b.pnl),
    expectancy: b.trades ? round(b.pnl / b.trades) : 0,
    avg_r: b.trades ? round(b.r / b.trades) : 0,
  }));

  const qualified = all.filter((b) => b.trades >= EDGE_MIN_TRADES);
  const tradeMore = qualified
    .filter((b) => b.pnl > 0)
    .sort((a, b) => b.pnl - a.pnl)
    .slice(0, 4);
  const stopTrading = qualified
    .filter((b) => b.pnl < 0)
    .sort((a, b) => a.pnl - b.pnl)
    .slice(0, 4);
  const rows = [...all]
    .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl))
    .slice(0, 12);

  return { min_trades: EDGE_MIN_TRADES, trade_more: tradeMore, stop_trading: stopTrading, rows };
}

function buildMonthlySeries(trades) {
  const map = new Map();
  for (const t of trades) {
    const month = String(t.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (!map.has(month)) map.set(month, { month, trades: 0, wins: 0, losses: 0, pnl: 0 });
    const m = map.get(month);
    m.trades += 1;
    if (t.result === 'win') m.wins += 1;
    else if (t.result === 'loss') m.losses += 1;
    m.pnl += Number(t.pnl_usd) || 0;
  }
  return [...map.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-12)
    .map((m) => ({
      ...m,
      pnl: round(m.pnl),
      win_rate: m.trades ? round((m.wins / m.trades) * 100, 1) : 0,
    }));
}

function buildWhatIfScenarios(sortedTrades, economicEvents, edgeMatrix) {
  const actual = summarizeSet(sortedTrades);
  const positions = clusterPositions(sortedTrades);
  const isLayered = positions.length < sortedTrades.length;
  const scenarios = [];

  const pushScenario = (id, title, subtitle, keptTrades) => {
    const removed = sortedTrades.length - keptTrades.length;
    if (removed <= 0) return;
    const sim = summarizeSet(keptTrades);
    const delta = round(sim.pnl - actual.pnl);
    scenarios.push({
      id,
      title,
      subtitle,
      removed_trades: removed,
      actual_pnl: actual.pnl,
      simulated_pnl: sim.pnl,
      delta_pnl: delta,
      actual_wr: actual.win_rate,
      simulated_wr: sim.win_rate,
    });
  };

  // Expand kept clusters back to their underlying trades so win rates & trade counts stay 100% apples-to-apples.
  const tradesForClusters = (keptClusters) => {
    const hasIds = sortedTrades.every((t) => Boolean(t.id));
    if (!hasIds) return keptClusters;
    const keepIds = new Set();
    for (const c of keptClusters) {
      for (const id of (c.ids || [])) keepIds.add(id);
    }
    return sortedTrades.filter((t) => keepIds.has(t.id));
  };

  // 1) Cap at 3 setups/trades per day (evaluated on clustered positions so layered entries aren't split mid-setup)
  const dayCounts = new Map();
  const cappedClusters = positions.filter((p) => {
    const day = String(p.date || '').slice(0, 10);
    const seen = dayCounts.get(day) || 0;
    dayCounts.set(day, seen + 1);
    return seen < OVERTRADING_THRESHOLD;
  });
  pushScenario(
    'cap_3_per_day',
    `Cap at ${OVERTRADING_THRESHOLD} ${isLayered ? 'setups' : 'trades'} / day`,
    `Keep only your first ${OVERTRADING_THRESHOLD} chronological ${isLayered ? 'clustered setups' : 'trades'} each session.`,
    tradesForClusters(cappedClusters),
  );

  // 2) Skip revenge entries (<=10m after a losing position closes)
  const revengeSkipClusters = [];
  for (let i = 0; i < positions.length; i += 1) {
    const curr = positions[i];
    if (i > 0 && positions[i - 1].result === 'loss') {
      const prevClose = parseMs(positions[i - 1].close_time);
      const currOpen = parseMs(curr.open_time);
      if (prevClose != null && currOpen != null) {
        const gapMin = (currOpen - prevClose) / 60_000;
        if (gapMin >= 0 && gapMin <= REVENGE_WINDOW_MINUTES) continue;
      }
    }
    revengeSkipClusters.push(curr);
  }
  pushScenario(
    'skip_revenge',
    `Wait >${REVENGE_WINDOW_MINUTES}m after any loss`,
    'Filter out rapid re-entries immediately after a losing position closes.',
    tradesForClusters(revengeSkipClusters),
  );

  // 3) Skip ±15m high-impact news entries
  const highEvents = (Array.isArray(economicEvents) ? economicEvents : [])
    .filter((ev) => String(ev?.impact || '').toLowerCase() === 'high' && !ev.all_day)
    .map((ev) => ({ ccy: String(ev.currency || '').toUpperCase(), ms: parseMs(ev.starts_at) }))
    .filter((ev) => ev.ccy && ev.ms != null);

  if (highEvents.length) {
    const winMs = NEWS_WINDOW_MINUTES * 60_000;
    const newsFree = sortedTrades.filter((t) => {
      const openMs = parseMs(t.open_time);
      if (openMs == null) return true;
      const ccys = currenciesForSymbol(t.symbol);
      if (!ccys.length) return true;
      return !highEvents.some((ev) => ccys.includes(ev.ccy) && Math.abs(openMs - ev.ms) <= winMs);
    });
    pushScenario(
      'skip_news',
      `Avoid ±${NEWS_WINDOW_MINUTES}m high-impact news`,
      'Skip entries within 15 minutes of matching-currency red-folder releases.',
      newsFree,
    );
  }

  // 4) Drop the #1 negative-expectancy setup bucket
  const worstEdge = edgeMatrix.stop_trading[0];
  if (worstEdge) {
    const withoutWorst = sortedTrades.filter((t) => {
      const sym = String(t.symbol || 'Unknown').trim() || 'Unknown';
      const ses = String(t.session || 'Any').trim() || 'Any';
      const dir = String(t.direction || 'any').trim().toLowerCase() || 'any';
      return `${sym}|${ses}|${dir}` !== worstEdge.key;
    });
    pushScenario(
      'drop_worst_edge',
      `Cut ${worstEdge.label}`,
      `Remove your costliest losing bucket (${worstEdge.trades} trades, ${worstEdge.win_rate}% WR).`,
      withoutWorst,
    );
  }

  return scenarios.sort((a, b) => b.delta_pnl - a.delta_pnl);
}

function buildPropReadiness(sortedTrades, summary, leaks) {
  const byDay = new Map();
  for (const t of sortedTrades) {
    const day = String(t.date || '').slice(0, 10);
    if (!day) continue;
    byDay.set(day, (byDay.get(day) || 0) + (Number(t.pnl_usd) || 0));
  }
  const dayEntries = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const dayPnls = dayEntries.map(([, p]) => p);
  const totalPositiveDayPnl = dayPnls.filter((p) => p > 0).reduce((s, x) => s + x, 0);
  const bestDayPnl = dayPnls.length ? Math.max(...dayPnls) : 0;
  const worstDayPnl = dayPnls.length ? Math.min(...dayPnls) : 0;
  const bestDaySharePct = totalPositiveDayPnl > 0 ? round((bestDayPnl / totalPositiveDayPnl) * 100, 1) : null;

  let worstLosingDaysStreak = 0;
  let curLossDays = 0;
  for (const p of dayPnls) {
    if (p < 0) {
      curLossDays += 1;
      worstLosingDaysStreak = Math.max(worstLosingDaysStreak, curLossDays);
    } else if (p > 0) {
      curLossDays = 0;
    }
  }

  const pf = summary.profit_factor;
  const checks = [
    {
      id: 'expectancy',
      label: 'Positive Edge',
      pass: summary.expectancy > 0 && (pf === null || pf >= 1.2),
      detail: `PF ${pf == null ? '∞' : pf.toFixed(2)}, expectancy ${summary.expectancy >= 0 ? '+' : '-'}$${Math.abs(summary.expectancy).toFixed(2)}/trade`,
    },
    {
      id: 'consistency',
      label: 'Consistency (<40% single day)',
      pass: bestDaySharePct == null ? false : bestDaySharePct <= 40,
      detail: bestDaySharePct == null
        ? 'No profitable days yet'
        : `Best day is ${bestDaySharePct}% of total winning-day PnL`,
    },
    {
      id: 'loss_control',
      label: 'Loss Streak Discipline',
      pass: (summary.streaks?.worst_loss_streak || 0) <= 4 && worstLosingDaysStreak <= 3,
      detail: `Worst streak: ${summary.streaks?.worst_loss_streak || 0} trades / ${worstLosingDaysStreak} red days`,
    },
    {
      id: 'tilt_control',
      label: 'No Tilt Sizing / Revenge',
      pass: !(leaks?.lot_spikes && leaks.lot_spikes.pnl < 0) && !(leaks?.revenge_trades && leaks.revenge_trades.pnl < 0),
      detail: leaks?.revenge_trades?.pnl < 0 || leaks?.lot_spikes?.pnl < 0
        ? 'Detected negative-PnL revenge entries or post-loss lot spikes'
        : 'Clean post-loss sizing & entry pacing',
    },
  ];

  const passed = checks.filter((c) => c.pass).length;
  const status = passed >= 4 ? 'strong' : passed >= 2 ? 'caution' : 'high_risk';

  return {
    status,
    passed,
    total: checks.length,
    trading_days: dayEntries.length,
    worst_day_pnl: round(worstDayPnl),
    best_day_pnl: round(bestDayPnl),
    best_day_share_pct: bestDaySharePct,
    checks,
  };
}

/**
 * Full deterministic Playbook & Executive Audit for a date window.
 */
export function buildPlaybookAudit(trades, economicEvents = [], meta = {}) {
  const list = Array.isArray(trades) ? trades : [];
  const sorted = [...list].sort((a, b) => String(a.open_time || tradeTimeKey(a)).localeCompare(String(b.open_time || tradeTimeKey(b))));
  const summary = buildPerformanceSummary(sorted, meta);
  const leaks = detectBehavioralLeaks(sorted, economicEvents);
  const edgeMatrix = buildEdgeMatrix(sorted);
  const monthly = buildMonthlySeries(sorted);
  const whatIf = buildWhatIfScenarios(sorted, economicEvents, edgeMatrix);
  const propReadiness = buildPropReadiness(sorted, summary, leaks);

  return {
    range: { key: meta.key || '90d', label: meta.label || 'Last 90 days', from: meta.from || null, to: meta.to || null },
    overview: {
      trades: summary.trade_count,
      positions: summary.position_count ?? summary.trade_count,
      wins: summary.wins,
      losses: summary.losses,
      breakeven: summary.breakeven,
      win_rate_pct: summary.win_rate,
      net_pnl: summary.net_pnl,
      avg_r: summary.avg_r,
      avg_win: summary.avg_win,
      avg_loss: summary.avg_loss,
      payoff_ratio: summary.payoff_ratio,
      expectancy: summary.expectancy,
      profit_factor: summary.profit_factor,
      sharpe: summary.sharpe,
      sortino: summary.sortino,
      max_drawdown: summary.max_drawdown,
      kelly_half_pct: summary.kelly_half_pct,
    },
    streaks: summary.streaks,
    by_session: summary.by_session,
    by_symbol: summary.by_symbol,
    by_weekday: summary.by_weekday,
    monthly,
    edge_matrix: edgeMatrix,
    what_if: whatIf,
    leaks,
    prop_readiness: propReadiness,
  };
}

/**
 * Pre-Session Game Plan for today: weekday historical edge, local-time high-impact news blackouts,
 * active focus rule, and current streak / tilt caution.
 */
export function buildPreSessionBrief({ trades = [], economicEvents = [], latestDebrief = null, todayIso, timeZone = 'Asia/Phnom_Penh' }) {
  const list = Array.isArray(trades) ? trades : [];
  const todayPrefix = String(todayIso).slice(0, 10);
  // Historical weekday edge uses strictly prior days (< today) so live intraday trades don't mutate it.
  const priorTrades = list.filter((t) => String(t.date || '').slice(0, 10) < todayPrefix);
  const histSummary = buildPerformanceSummary(priorTrades);
  const fullSummary = buildPerformanceSummary(list);
  const d = new Date(`${todayPrefix}T12:00:00Z`);
  const weekday = Number.isNaN(d.getTime()) ? 'Today' : WEEKDAYS[d.getUTCDay()];

  const weekdayRow = (histSummary.by_weekday || []).find((w) => w.name === weekday) || null;
  let weekdayVerdict = 'neutral';
  if (weekdayRow && weekdayRow.trades >= 3) {
    if (weekdayRow.pnl > 0 && weekdayRow.win_rate >= 50) weekdayVerdict = 'strong';
    else if (weekdayRow.pnl < 0) weekdayVerdict = 'weak';
  }

  // Relevant currencies from trader's top traded symbols (fallback USD so gold/indices traders always see major USD news)
  const relevantCcys = new Set();
  for (const s of (fullSummary.by_symbol || []).slice(0, 6)) {
    for (const c of currenciesForSymbol(s.name)) relevantCcys.add(c);
  }
  if (relevantCcys.size === 0) relevantCcys.add('USD');

  const newsBlackouts = (Array.isArray(economicEvents) ? economicEvents : [])
    .filter((ev) => String(ev?.impact || '').toLowerCase() === 'high' && !ev.all_day)
    .map((ev) => {
      const ms = parseMs(ev.starts_at);
      if (ms == null) return null;
      const localDay = (() => {
        try {
          const p = Object.fromEntries(
            new Intl.DateTimeFormat('en-US', {
              timeZone: timeZone || 'Asia/Phnom_Penh',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            })
              .formatToParts(new Date(ms))
              .map((x) => [x.type, x.value]),
          );
          return `${p.year}-${p.month}-${p.day}`;
        } catch {
          return new Date(ms).toISOString().slice(0, 10);
        }
      })();
      if (localDay !== todayPrefix) return null;
      const currency = String(ev.currency || '').toUpperCase();
      if (!relevantCcys.has(currency)) return null;
      const winMs = NEWS_WINDOW_MINUTES * 60_000;
      return {
        currency,
        title: String(ev.title || '').trim(),
        starts_at: ev.starts_at,
        local_time: formatLocalHHMM(ms, timeZone),
        blackout_window: `${formatLocalHHMM(ms - winMs, timeZone)}–${formatLocalHHMM(ms + winMs, timeZone)}`,
        _ms: ms,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a._ms - b._ms)
    .map(({ _ms, ...rest }) => rest);

  const curStreak = fullSummary.streaks?.current_streak || { type: null, count: 0 };
  const tiltCaution = curStreak.type === 'loss' && curStreak.count >= 2;

  return {
    date: todayPrefix,
    weekday,
    time_zone: timeZone || 'Asia/Phnom_Penh',
    active_focus: latestDebrief?.content?.focus_next || null,
    active_focus_from: latestDebrief?.period_start || null,
    weekday_edge: weekdayRow
      ? {
          weekday,
          trades: weekdayRow.trades,
          win_rate: weekdayRow.win_rate,
          pnl: weekdayRow.pnl,
          verdict: weekdayVerdict,
        }
      : { weekday, trades: 0, win_rate: 0, pnl: 0, verdict: 'neutral' },
    current_streak: curStreak,
    tilt_caution: tiltCaution,
    watched_currencies: [...relevantCcys],
    news_blackouts: newsBlackouts,
  };
}
