/**
 * Agentic Tool-Calling engine for FinHubKH AI Advisor Copilot.
 * Instead of dumping 10,000 trades into every chat turn, Gemini calls only the exact
 * deterministic analytics tools needed to answer the trader's question across any date range.
 */
import { addDaysIso } from './dates.js';
import { detectBehavioralLeaks } from './leaks.js';
import { buildPlaybookAudit, buildPreSessionBrief, resolveAuditRange } from './playbook.js';
import { NOTE_CHARS, promptZone, slimStats, toPromptTrades } from './prompts.js';
import { buildPerformanceSummary } from './stats.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isDay(v) {
  return typeof v === 'string' && ISO_DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export const ADVISOR_TOOL_DECLARATIONS = Object.freeze([
  {
    name: 'get_account_overview',
    description: 'Get aggregated trading performance metrics (Net PnL, win rate, profit factor, expectancy, avg R, Sharpe, Sortino, max drawdown, streaks, and breakdowns by symbol, session, direction, model, and weekday) for a date range or preset.',
    parameters: {
      type: 'OBJECT',
      properties: {
        range: {
          type: 'STRING',
          enum: ['today', '7d', '30d', '90d', 'month', 'all'],
          description: 'Preset date window. Ignored if from_date and to_date are provided.',
        },
        from_date: { type: 'STRING', description: 'Optional start date YYYY-MM-DD.' },
        to_date: { type: 'STRING', description: 'Optional end date YYYY-MM-DD.' },
      },
    },
  },
  {
    name: 'get_behavioral_leaks',
    description: 'Detect execution & psychological leaks with exact dollar impact: revenge entries (<=10m after a loss), overtrading after setup #3, post-loss lot size spikes, hold-time asymmetry (losers held longer than winners), and high-impact news collisions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        range: {
          type: 'STRING',
          enum: ['today', '7d', '30d', '90d', 'month', 'all'],
          description: 'Preset date window (default 30d).',
        },
        from_date: { type: 'STRING', description: 'Optional start date YYYY-MM-DD.' },
        to_date: { type: 'STRING', description: 'Optional end date YYYY-MM-DD.' },
      },
    },
  },
  {
    name: 'query_trades',
    description: 'List individual closed trades matching optional date, symbol, outcome, or session filters. Returns local open/close times, symbol, direction, PnL, R-multiple, lot size, setup, and notes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        range: { type: 'STRING', enum: ['today', 'yesterday', '7d', '30d', '90d', 'month', 'all'] },
        from_date: { type: 'STRING', description: 'Optional start date YYYY-MM-DD.' },
        to_date: { type: 'STRING', description: 'Optional end date YYYY-MM-DD.' },
        symbol: { type: 'STRING', description: 'Optional symbol filter, e.g. XAUUSD, EURUSD, NAS100.' },
        result: { type: 'STRING', enum: ['win', 'loss', 'be'], description: 'Optional trade outcome filter.' },
        session: { type: 'STRING', description: 'Optional market session filter (asian, london, new york).' },
        sort: { type: 'STRING', enum: ['newest', 'worst', 'best'], description: 'Sort order (default newest).' },
        limit: { type: 'INTEGER', description: 'Max trades to return (1-25, default 15).' },
      },
    },
  },
  {
    name: 'get_edge_playbook',
    description: 'Run full Edge Playbook & What-If Simulator: top winning setup buckets (trade_more), costliest bleeders (stop_trading), exact-replay What-If scenarios (cap 3/day, skip revenge, skip news, drop worst bucket), monthly PnL trajectory, and Prop-Firm Survival Readiness audit.',
    parameters: {
      type: 'OBJECT',
      properties: {
        range: { type: 'STRING', enum: ['month', '30d', '90d', 'all'], description: 'Audit window (default 90d).' },
      },
    },
  },
  {
    name: 'get_pre_session_plan',
    description: 'Get today’s live Pre-Session Game Plan: active focus rule from the latest debrief, historical edge for today’s weekday (90d), current win/loss streak & tilt caution, and today’s matching-currency high-impact news blackout windows (±15m) in the trader’s local timezone.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'search_journal_notes',
    description: 'Semantic search across the trader’s personal trade notes and journal book entries.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Topic or keywords to search for in journal notes.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_recent_debriefs',
    description: 'Read recent AI-generated daily or weekly debriefs including their grade, headline, main mistake, and focus rule.',
    parameters: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING', enum: ['daily', 'weekly', 'all'], description: 'Filter by debrief kind (default all).' },
        limit: { type: 'INTEGER', description: 'Number of recent debriefs (1-6, default 3).' },
      },
    },
  },
]);

export function toolStatusLabel(name, args = {}) {
  const range = args?.from_date && args?.to_date
    ? `${args.from_date} to ${args.to_date}`
    : (args?.range || '');
  switch (name) {
    case 'get_account_overview':
      return range ? `Analyzing ${range} performance metrics…` : 'Analyzing account performance…';
    case 'get_behavioral_leaks':
      return range ? `Scanning ${range} behavioral leaks…` : 'Scanning behavioral leaks…';
    case 'query_trades':
      if (args?.symbol) return `Looking up ${String(args.symbol).toUpperCase()} trades…`;
      return range ? `Loading ${range} trades…` : 'Querying closed trades…';
    case 'get_edge_playbook':
      return `Running ${args?.range || '90d'} edge playbook & What-If audit…`;
    case 'get_pre_session_plan':
      return 'Checking today’s pre-session plan & news blackouts…';
    case 'search_journal_notes':
      return 'Searching journal notes…';
    case 'get_recent_debriefs':
      return 'Reading recent debriefs…';
    default:
      return 'Analyzing trading data…';
  }
}

function resolveWindow(args, today) {
  if (isDay(args?.from_date) && isDay(args?.to_date)) {
    return args.from_date <= args.to_date
      ? { from: args.from_date, to: args.to_date, label: `${args.from_date} to ${args.to_date}` }
      : { from: args.to_date, to: args.from_date, label: `${args.to_date} to ${args.from_date}` };
  }
  const r = String(args?.range || '30d').toLowerCase();
  if (r === 'today') return { from: today, to: today, label: 'Today' };
  if (r === 'yesterday') {
    const y = addDaysIso(today, -1);
    return { from: y, to: y, label: 'Yesterday' };
  }
  if (r === '7d') return { from: addDaysIso(today, -6), to: today, label: 'Last 7 days' };
  return resolveAuditRange(r, today);
}

/**
 * Creates a request-scoped tool executor with in-memory memoization so overlapping tool calls
 * never hit Supabase twice for the same date window, and tracks concrete referenced trades.
 */
export function createToolExecutor(deps) {
  const tradesCache = new Map();
  const eventsCache = new Map();
  const referencedMap = new Map();
  const timeZone = promptZone(deps.timeZone);

  async function cachedTrades(from, to) {
    const key = `${from}:${to}`;
    if (!tradesCache.has(key)) {
      tradesCache.set(key, deps.loadTrades(from, to));
    }
    return tradesCache.get(key);
  }

  async function cachedEvents(from, to) {
    if (typeof deps.loadHighImpactEvents !== 'function') return [];
    const key = `${from}:${to}`;
    if (!eventsCache.has(key)) {
      eventsCache.set(key, deps.loadHighImpactEvents(from, to).catch(() => []));
    }
    return eventsCache.get(key);
  }

  function rememberTrades(rows) {
    for (const t of rows) {
      if (!t?.id || referencedMap.size >= 8) continue;
      if (!referencedMap.has(t.id)) {
        referencedMap.set(t.id, {
          id: t.id,
          date: t.date,
          symbol: t.symbol || 'Trade',
          direction: t.direction || null,
          result: t.result || null,
          pnl_usd: Number(t.pnl_usd) || 0,
          r_value: Number(t.r_value) || 0,
        });
      }
    }
  }

  async function execute(name, args = {}) {
    if (name === 'get_account_overview') {
      const win = resolveWindow(args, deps.today);
      const trades = await cachedTrades(win.from, win.to);
      if (!trades.length) return { range: win, trade_count: 0, note: 'No closed trades in this period.' };
      const summary = buildPerformanceSummary(trades, { from_date: win.from, to_date: win.to });
      return { range: win, ...slimStats(summary) };
    }

    if (name === 'get_behavioral_leaks') {
      const win = resolveWindow({ range: '30d', ...args }, deps.today);
      const [trades, events] = await Promise.all([cachedTrades(win.from, win.to), cachedEvents(win.from, win.to)]);
      if (!trades.length) return { range: win, leaks: null, note: 'No closed trades in this period.' };
      const leaks = detectBehavioralLeaks(trades, events);
      return { range: win, trade_count: trades.length, leaks };
    }

    if (name === 'query_trades') {
      const win = resolveWindow({ range: '30d', ...args }, deps.today);
      let trades = await cachedTrades(win.from, win.to);
      if (args?.symbol) {
        const needle = String(args.symbol).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        trades = trades.filter((t) => String(t.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '').includes(needle));
      }
      if (args?.result && ['win', 'loss', 'be'].includes(String(args.result).toLowerCase())) {
        const wanted = String(args.result).toLowerCase();
        trades = trades.filter((t) => String(t.result || '').toLowerCase() === wanted);
      }
      if (args?.session) {
        const ses = String(args.session).trim().toLowerCase();
        trades = trades.filter((t) => String(t.session || '').toLowerCase().includes(ses));
      }
      const sort = String(args?.sort || 'newest').toLowerCase();
      let ordered = [...trades];
      if (sort === 'worst') ordered.sort((a, b) => (Number(a.pnl_usd) || 0) - (Number(b.pnl_usd) || 0));
      else if (sort === 'best') ordered.sort((a, b) => (Number(b.pnl_usd) || 0) - (Number(a.pnl_usd) || 0));
      const limit = Math.max(1, Math.min(25, Number(args?.limit) || 15));
      const sliced = sort === 'newest' ? null : ordered.slice(0, limit);
      const promptList = sliced
        ? toPromptTrades(sliced, limit, timeZone)
        : toPromptTrades(ordered, limit, timeZone);
      const matchedSource = sliced || ordered.filter((t) => Object.values(promptList.refMap).includes(t.id));
      rememberTrades(matchedSource.slice(0, 6));
      return {
        range: win,
        total_matching: trades.length,
        time_zone: timeZone,
        trades: promptList.rows.map(({ ref: _ref, ...rest }) => rest),
      };
    }

    if (name === 'get_edge_playbook') {
      const range = resolveAuditRange(args?.range || '90d', deps.today);
      const [trades, events] = await Promise.all([cachedTrades(range.from, range.to), cachedEvents(range.from, range.to)]);
      if (!trades.length) return { range, trade_count: 0, note: 'No closed trades in this window.' };
      return buildPlaybookAudit(trades, events, range);
    }

    if (name === 'get_pre_session_plan') {
      const from90d = addDaysIso(deps.today, -89);
      const [trades, events, debriefs] = await Promise.all([
        cachedTrades(from90d, deps.today),
        cachedEvents(deps.today, deps.today),
        deps.loadLatestDebriefs(),
      ]);
      return buildPreSessionBrief({
        trades,
        economicEvents: events,
        latestDebrief: debriefs?.[0] || null,
        todayIso: deps.today,
        timeZone,
      });
    }

    if (name === 'search_journal_notes') {
      const query = String(args?.query || '').trim();
      if (!query) return { notes: [] };
      const notes = await deps.searchNotes(query);
      return {
        notes: (notes || []).slice(0, 6).map((n) => ({
          date: n?.metadata?.date || null,
          text: String(n?.content || '').trim().slice(0, NOTE_CHARS),
        })),
      };
    }

    if (name === 'get_recent_debriefs') {
      const debriefs = await deps.loadLatestDebriefs();
      const kind = String(args?.kind || 'all').toLowerCase();
      const filtered = kind === 'daily' || kind === 'weekly'
        ? debriefs.filter((d) => d.kind === kind)
        : debriefs;
      const limit = Math.max(1, Math.min(6, Number(args?.limit) || 3));
      return {
        debriefs: filtered.slice(0, limit).map((d) => {
          const content = { ...(d.content || {}) };
          delete content.trade_ids;
          return { kind: d.kind, from: d.period_start, to: d.period_end, grade: d.grade, content };
        }),
      };
    }

    return { error: `Unknown tool: ${name}` };
  }

  return {
    execute,
    getReferencedTrades: () => [...referencedMap.values()],
  };
}
