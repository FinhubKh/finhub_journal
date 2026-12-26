/** Display helpers for the AI Coach (v2 Coach page, Overview card, Settings). */

export const COACH_SEEN_EVENT = 'coach:seen';
/** Fired after the coach settings were saved (the sidebar dot re-checks: it shows only while the coach is on). */
export const COACH_SETTINGS_EVENT = 'coach:settings';
/**
 * The chat limits below are enforced by the coach function (COACH_MAX_MESSAGE_CHARS and COACH_DAILY_MESSAGE_LIMIT in
 * supabase/functions/_shared/coach/chat.js). They are repeated here, not imported, so the page does not bundle the
 * worker's prompt and stats code; coachView.test.js fails if either value drifts.
 */
export const COACH_MAX_CHARS = 2000;
export const COACH_DAILY_MESSAGE_LIMIT = 40;
export const DEFAULT_TIMEZONE = 'Asia/Phnom_Penh';

const TONES = { A: 'good', B: 'accent', C: 'warn', D: 'bad' };
export function gradeTone(grade) {
  return TONES[grade] || 'neutral';
}

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const asDate = (iso) => new Date(`${iso}T00:00:00Z`);

export function periodLabel(d) {
  if (d.kind === 'weekly') return `Week of ${SHORT.format(asDate(d.period_start))} – ${SHORT.format(asDate(d.period_end))}`;
  return DAY.format(asDate(d.period_start));
}

/** 'ready' when there is text to show (also while a rewrite runs), 'failed', or 'working'. */
export function debriefView(d) {
  if (d.content) return 'ready';
  if (d.status === 'failed') return 'failed';
  return 'working';
}

/** True while the worker still owes this debrief some text (a first write or a rewrite). */
export function isWorking(d) {
  return d.status === 'pending' || d.status === 'running' || d.status === 'stale';
}

/**
 * The id of the newest debrief in a feed (`items[0]`) if the worker still owes it text, else null. A `stale` row
 * that still has its old text counts: it is shown as ready (old text and an "updating" note) but is being rewritten.
 */
export function newestWorkingId(items) {
  const top = items?.[0];
  return top && isWorking(top) ? top.id : null;
}

const FINISHED = new Set(['ready', 'failed']);

/**
 * Whether `incoming` (an answer from /generate, Retry or the poll) may replace `local` on screen. A
 * finished (`ready` or `failed`) row always replaces a row the worker is still on: nothing "older" can
 * be more current than a result, and it keeps a clock that is a little off from hiding one. Otherwise
 * it must not be older: a /generate answer is a snapshot from when the request began, so it can arrive
 * after a poll has already shown the finished row. A missing or unreadable `updated_at` on either side
 * (an optimistic partial row, say) cannot prove the answer is old, so it is applied.
 */
export function isNotOlder(incoming, local) {
  if (FINISHED.has(incoming?.status) && local && isWorking(local)) return true;
  const a = Date.parse(incoming?.updated_at);
  const b = Date.parse(local?.updated_at);
  if (Number.isNaN(a) || Number.isNaN(b)) return true;
  return a >= b;
}

/**
 * Tries a debrief gets in all: 3 from the worker, 3 from Retry (see claim_coach_debrief). Not the worker's own
 * MAX_ATTEMPTS (3, in debrief.js); coachView.test.js checks this against the migration.
 */
export const MAX_TOTAL_ATTEMPTS = 6;

/** Whether Retry can still do anything: the backend refuses `no_trades` and rows with all attempts used. */
export function canRetry(d) {
  return d.status === 'failed' && d.error !== 'no_trades' && (d.attempts ?? 0) < MAX_TOTAL_ATTEMPTS;
}

/**
 * Has the card been on screen long enough to count as read? Half of it must show, or, for a card
 * taller than the screen, its visible part must fill half the screen.
 */
export function countsAsSeen(entry) {
  if (entry.intersectionRatio >= 0.5) return true;
  const root = entry.rootBounds;
  return Boolean(root) && root.height > 0 && entry.intersectionRect.height >= root.height * 0.5;
}

/** `rows` sorted to follow `ids` (rows whose id is not listed go last); the input is not changed. */
export function orderByIds(rows, ids) {
  const rank = new Map((ids || []).map((id, i) => [id, i]));
  const at = (row) => (rank.has(row.id) ? rank.get(row.id) : Number.MAX_SAFE_INTEGER);
  return [...rows].sort((a, b) => at(a) - at(b));
}

const FOLLOWED = { yes: 'Followed', partly: 'Partly followed', no: 'Not followed' };
export function followedLabel(value) {
  return FOLLOWED[value] || null;
}

// Codes the coach Edge Function answers with (supabase/functions/_shared/coach/routes.js, chat.js).
// The client puts the code in `err.code`, and also in `err.message`, so each one needs a plain sentence here.
const ERRORS = {
  coach_daily_limit: `You've reached today's ${COACH_DAILY_MESSAGE_LIMIT} AI Advisor messages. Limits reset tomorrow.`,
  coach_offline: 'AI Advisor is offline, try again in a bit.',
  coach_disabled: 'AI Advisor is switched off right now.',
  coach_off: 'Turn AI Advisor on in Settings to chat.',
  bad_request: 'That request looked wrong. Reload the page and try again.',
  accountId_required: 'That request looked wrong. Reload the page and try again.',
  debriefId_required: 'That request looked wrong. Reload the page and try again.',
  message_required: 'Type a message first.',
  message_too_long: `Keep it under ${COACH_MAX_CHARS.toLocaleString('en-US')} characters.`,
  not_found: 'That account or debrief was not found.',
  no_trades: 'No closed trades found in this date range yet.',
  internal_error: 'AI Advisor hit a snag. Try again in a bit.',
  Unauthorized: 'Could not verify your session. Reload the page and try again.',
};

// Only a table's own keys count: a code such as 'constructor' must not find Object.prototype's.
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);

// A bare identifier such as `coach_off` is a code, not something to show.
const LOOKS_LIKE_CODE = /^[A-Za-z]+(?:_[A-Za-z]+)+$/;
const GENERIC_ERROR = 'Something went wrong.';

/** A sentence for an error from the coach function or PostgREST: a mapped code, else its readable message. */
export function chatErrorMessage(err) {
  const mapped = own(ERRORS, err?.code);
  if (mapped) return mapped;
  const message = err?.message;
  if (!message || message === err?.code || LOOKS_LIKE_CODE.test(message)) return GENERIC_ERROR;
  return message;
}

/** The settings trigger refuses a timezone Postgres does not know with this SQLSTATE (invalid_parameter_value). */
export function isUnknownTimezone(err) {
  return err?.code === '22023';
}

/** Short, non-alarming note for when turning the coach on had to use DEFAULT_TIMEZONE instead of the browser's. */
export function timezoneFallbackNote(zone = DEFAULT_TIMEZONE, { inSettings = false } = {}) {
  return `We set your time zone to ${zone}. You can change it ${inSettings ? 'below' : 'in Settings'}.`;
}

/**
 * Saves `patch` through `save(patch)`. The very first save stores the browser's zone along with it
 * (`timezone`), and the database refuses a zone it does not know. When that happens, saves again with
 * DEFAULT_TIMEZONE, so the trader can still change their settings and pick another zone later.
 * A zone the trader picked themselves (`patch.timezone`) is never replaced. Resolves to `{ fellBack }`.
 */
export async function saveWithZoneFallback(save, patch, timezone) {
  try {
    await save(patch);
    return { fellBack: false };
  } catch (e) {
    if (!isUnknownTimezone(e) || patch.timezone !== undefined || timezone === DEFAULT_TIMEZONE) throw e;
    await save({ ...patch, timezone: DEFAULT_TIMEZONE });
    return { fellBack: true };
  }
}

/** Turns the coach on through `save(patch)`; falls back to DEFAULT_TIMEZONE as saveWithZoneFallback does. */
export function enableWithFallback(save, timezone) {
  return saveWithZoneFallback(save, { enabled: true }, timezone);
}

/**
 * What to send for `patch`. Once a settings row exists, only the patch: the upsert then updates just those
 * columns, so a change made in another tab is not written over. The first save has no row to merge into, so it
 * sends every field (`settings` as loaded, with the browser's zone) to store the zone along with the change.
 */
export function settingsToSave(settings, patch) {
  if (settings?.saved) return { ...patch };
  const { enabled, language, timezone } = settings || {};
  return { enabled, language, timezone, ...patch };
}

/**
 * The zone draft after the trader picks `picked` in the timezone select: null (nothing to save) if it is already the
 * zone in force, which is the one being saved right now (`inFlight`) if a save is running, else the saved one.
 * Comparing with the saved zone alone would drop a pick of it while a different zone is still being saved,
 * and that save would then win.
 */
export function zoneDraftFor(picked, inFlight, saved) {
  return picked === (inFlight ?? saved) ? null : picked;
}

const DAILY_CUTOFF_MINUTES = 6 * 60;
const pad2 = (n) => String(n).padStart(2, '0');

/** The zone's UTC offset in minutes at `now` (+420 for Asia/Phnom_Penh), read from Intl so DST and half-hour zones are right. */
function utcOffsetMinutes(timeZone, now) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const localAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return Math.round((localAsUtc - Math.floor(now.getTime() / 1000) * 1000) / 60_000);
}

/**
 * 'HH:MM' local time at which the daily debrief for a day arrives, the next morning or later. It is the later of 06:00
 * local and 00:00 UTC of that day (the coach waits for the UTC day, which trades.date follows, to end; see
 * enqueue_coach_debriefs): zones east of UTC+6 wait for UTC midnight (Phnom Penh 07:00, Tokyo 09:00), the rest get 06:00.
 * Uses the zone's offset at `now`; an unknown or missing zone gives '06:00'.
 */
export function dailyArrivalTime(timeZone, now = new Date()) {
  try {
    if (!timeZone) return '06:00';
    // UTC midnight is `offset` minutes into the local day when the offset is positive; for a zone west of UTC it is the
    // evening before, which is always earlier than 06:00 on the day that matters.
    const minutes = Math.max(DAILY_CUTOFF_MINUTES, utcOffsetMinutes(timeZone, now));
    return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
  } catch {
    return '06:00';
  }
}

export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

const FALLBACK_ZONES = ['Asia/Phnom_Penh', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Tokyo', 'Europe/London', 'America/New_York', 'UTC'];
export function timezoneOptions(current) {
  let zones = FALLBACK_ZONES;
  try {
    if (typeof Intl.supportedValuesOf === 'function') zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = FALLBACK_ZONES;
  }
  const list = current && !zones.includes(current) ? [current, ...zones] : zones;
  return list.map((z) => ({ value: z, label: z.replace(/_/g, ' ') }));
}

/**
 * The account the coach shows. With one account selected in the switcher, that one. In the
 * all-accounts view the coach still needs one account (debriefs and chat are per account): the one
 * picked on the coach page while it exists, else the default account, else the first. Null with none.
 */
export function coachAccountId({ viewMode, activeAccountId, accounts = [], picked = null }) {
  if (viewMode === 'account' && activeAccountId) return activeAccountId;
  if (picked && accounts.some((a) => a.id === picked)) return picked;
  return (accounts.find((a) => a.is_default) || accounts[0])?.id || null;
}

/** Analyses a trader may start a day (the database's coach_credit_limit()). */
export const COACH_DAILY_CREDITS = 3;

/** The counter under the Analyze bar; '' while credits are unknown. */
export function creditsLabel(credits) {
  if (!credits) return '';
  if (credits.left <= 0) return 'No analyses left today · back at midnight';
  return `${credits.left} of ${credits.limit ?? COACH_DAILY_CREDITS} analyses left today · resets at midnight`;
}

/** One option of the day select, e.g. 'Mon 7 Dec · 11 trades · analyzed'. */
export function tradeDayLabel(row) {
  const day = periodLabel({ kind: 'daily', period_start: row.day, period_end: row.day });
  const trades = `${row.trades} trade${row.trades === 1 ? '' : 's'}`;
  const analyzed = row.debrief_status === 'ready' || row.debrief_status === 'stale';
  return `${day} · ${trades}${analyzed ? ' · analyzed' : ''}`;
}

/**
 * The Analyze button for the picked day: label and whether it can be pressed. Order: a press in flight, a write
 * running, then a failed write the worker will retry on its own (a pending or stale row with an `error`; the
 * database refuses Analyze for it as `busy` until the retry is due), then the credits.
 */
export function analyzeAction({ debrief, credits, busy }) {
  if (busy) return { label: 'Analyzing…', disabled: true };
  if (debrief?.status === 'running') return { label: 'Writing…', disabled: true };
  if ((debrief?.status === 'pending' || debrief?.status === 'stale') && debrief.error) return { label: 'Retrying soon…', disabled: true };
  const label = debrief?.content ? 'Analyze again · 1 credit' : 'Analyze · 1 credit';
  return { label, disabled: !credits || credits.left <= 0 };
}

/**
 * The note under the bar after an Analyze press, read from the row the server stored and whether the credit came
 * back, so it also tells the truth when the press did not write a new debrief. '' when the day was written and the
 * credit stays spent. A rewrite that kept failing ends 'ready' with its old text and an `error`: not a new write.
 */
export function analyzeNote({ debrief, refunded }) {
  if (debrief?.status === 'ready' && !debrief.error) {
    return refunded ? 'Your credit is back; AI Advisor had already written this day.' : '';
  }
  if (!refunded) return "AI Advisor didn't finish. It will try again on its own.";
  if (debrief?.status === 'failed') return "AI Advisor couldn't analyze this day. Your credit is back.";
  if (debrief?.status === 'ready') return "AI Advisor couldn't rewrite this day. Your credit is back; the earlier debrief is still here.";
  return "AI Advisor didn't finish. Your credit is back; it will try again on its own.";
}

const ANALYZE_ERRORS = {
  no_credits: 'No analyses left today. Credits reset at midnight.',
  busy: 'Your AI Advisor is on this day or will retry it shortly. Check back in a few minutes.',
  bad_day: 'That day can\'t be analyzed. Pick a day you traded in the last 90 days.',
  coach_off: 'Turn AI Advisor on in Settings first.',
};

/**
 * A sentence for a failed POST /coach/analyze. The database also refuses at 6 presses a day, refunded ones included,
 * and that answer is `no_credits` while some credits are still left: it must not say there are none.
 */
export function analyzeErrorMessage(err) {
  if (err?.code === 'no_credits' && err.credits?.left > 0) return 'You\'ve reached today\'s limit on tries. Back at midnight.';
  return own(ANALYZE_ERRORS, err?.code) || chatErrorMessage(err);
}

/** Signed USD string for debrief KPIs (+$120.50, -$45.00, $0.00). */
export function formatSignedUsd(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n * 100) / 100;
  if (Math.abs(rounded) < 0.005) return '$0.00';
  const sign = rounded < 0 ? '-' : '+';
  return `${sign}$${Math.abs(rounded).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function inferScoreFromReasons(reasons, grade) {
  if (Array.isArray(reasons) && reasons.length) {
    let sum = 0;
    let matched = false;
    for (const r of reasons) {
      const m = String(r).match(/\(\+(\d+)\)/);
      if (m) {
        sum += Number(m[1]);
        matched = true;
      }
    }
    if (matched) return sum;
  }
  return { A: 4, B: 3, C: 2, D: 1 }[grade] ?? null;
}

/** Extract structured KPIs, score breakdown, and leak alerts from a debrief's stats_snapshot. */
export function debriefMetrics(debrief) {
  const snap = debrief?.stats_snapshot;
  if (!snap || typeof snap !== 'object') return null;
  const ov = snap.period?.overview;
  const gradeReasons = Array.isArray(snap.grade_reasons) ? snap.grade_reasons.filter(Boolean) : [];
  const leaksAlerts = Array.isArray(snap.leaks?.alerts) ? snap.leaks.alerts.filter((a) => a?.label) : [];
  if (!ov && !gradeReasons.length && !leaksAlerts.length) return null;

  const worstRaw = Number(snap.period?.worst_trade?.pnl_usd);
  const worstLoss = Number.isFinite(worstRaw) && worstRaw < 0 ? worstRaw : null;
  const gradeScore = typeof snap.grade_score === 'number'
    ? snap.grade_score
    : inferScoreFromReasons(gradeReasons, debrief?.grade);

  return {
    hasOverview: Boolean(ov && Number(ov.trades) > 0),
    netPnl: Number(ov?.net_pnl ?? 0),
    trades: Number(ov?.trades ?? 0),
    wins: Number(ov?.wins ?? 0),
    losses: Number(ov?.losses ?? 0),
    winRate: Number(ov?.win_rate_pct ?? 0),
    profitFactor: ov?.profit_factor == null ? null : Number(ov.profit_factor),
    expectancy: Number(ov?.expectancy ?? 0),
    worstLoss,
    bySymbol: Array.isArray(snap.period?.by_symbol) ? snap.period.by_symbol : [],
    gradeScore,
    gradeReasons,
    leaksAlerts,
  };
}

const LEAK_STARTERS = {
  revenge: 'How much did my revenge entries cost and how do I stop them?',
  overtrading: 'Why did my performance drop after trade #3?',
  lot_spike: 'Review my post-loss lot size spikes',
  hold_time: 'Why am I holding losing trades longer than winners?',
  news: 'Which high-impact news releases hurt my execution?',
};

/** Context-aware chat starter chips driven by the active thread or latest debrief metrics. */
export function buildChatStarters(thread, latestDebrief = null) {
  const source = thread || latestDebrief;
  const metrics = debriefMetrics(source);
  const starters = [];
  const add = (q) => {
    if (q && !starters.includes(q) && starters.length < 3) starters.push(q);
  };

  if (thread) {
    add('Why this grade?');
    const topLeak = metrics?.leaksAlerts?.[0]?.kind;
    if (topLeak && LEAK_STARTERS[topLeak]) add(LEAK_STARTERS[topLeak]);
    add('Show me the trades behind the main mistake');
    add('How do I enforce this rule next session?');
    return starters;
  }

  const topLeak = metrics?.leaksAlerts?.[0]?.kind;
  if (topLeak && LEAK_STARTERS[topLeak]) add(LEAK_STARTERS[topLeak]);

  const worstSym = (metrics?.bySymbol || [])
    .filter((s) => Number(s.pnl) < 0)
    .sort((a, b) => Number(a.pnl) - Number(b.pnl))[0];
  if (worstSym?.name) {
    add(`Why did ${worstSym.name} cost me ${formatSignedUsd(worstSym.pnl)}?`);
  }

  add('What is my highest-cost execution leak?');
  add('How was my week vs my 30-day baseline?');
  add('What rule should I enforce next session?');
  return starters;
}

/** Parse plain-text advisor output into safe paragraph and bullet-list blocks (no raw HTML). */
export function parseAdvisorBlocks(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let para = [];
  let list = [];

  const flushPara = () => {
    if (!para.length) return;
    blocks.push({ type: 'p', text: para.join('\n') });
    para = [];
  };
  const flushList = () => {
    if (!list.length) return;
    blocks.push({ type: 'ul', items: list });
    list = [];
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }
    const bullet = trimmed.match(/^(?:[-•*])\s+(.+)$/);
    if (bullet) {
      flushPara();
      list.push(bullet[1]);
    } else {
      flushList();
      para.push(trimmed);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

export function formatRelativeTime(iso) {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return SHORT.format(new Date(ms));
}

/** Clean plain-text report for 1-click Copy on a debrief card. */
export function formatDebriefCopyText(debrief) {
  const c = debrief?.content || {};
  const m = debriefMetrics(debrief);
  const lines = [
    `FinHubKH AI Advisor — ${periodLabel(debrief)}${debrief?.grade ? ` (Grade ${debrief.grade})` : ''}`,
  ];
  if (m?.hasOverview) {
    const pf = m.profitFactor == null ? '—' : m.profitFactor.toFixed(2);
    lines.push(`Stats: ${formatSignedUsd(m.netPnl)} | ${m.trades} trades (${m.wins}W/${m.losses}L, ${m.winRate.toFixed(1)}% WR) | PF ${pf}`);
  }
  if (m?.leaksAlerts?.length) {
    lines.push(`Flags: ${m.leaksAlerts.map((a) => a.label).join(' · ')}`);
  }
  if (c.headline) lines.push('', c.headline);
  if (c.explanation) lines.push(c.explanation);
  if (c.main_mistake) lines.push('', `Main mistake: ${c.main_mistake}`);
  if (c.focus_next) lines.push(`Focus next: ${c.focus_next}`);
  return lines.join('\n');
}
