/** Display helpers for the AI Coach (v2 Coach page, Overview card, Settings). */

export const COACH_SEEN_EVENT = 'coach:seen';
export const COACH_MAX_CHARS = 1000;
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

const FOLLOWED = { yes: 'Followed', partly: 'Partly followed', no: 'Not followed' };
export function followedLabel(value) {
  return FOLLOWED[value] || null;
}

// Codes the coach Edge Function answers with (supabase/functions/_shared/coach/routes.js, chat.js).
// The client puts the code in `err.code`, and also in `err.message`, so each one needs a plain sentence here.
const ERRORS = {
  coach_daily_limit: "You've used today's 40 coach messages. Back tomorrow, bro.",
  coach_offline: 'Coach is offline, try again in a bit.',
  coach_disabled: 'Coach is switched off right now.',
  coach_off: 'Turn the coach on in Settings to chat.',
  bad_request: 'That request looked wrong. Reload the page and try again.',
  accountId_required: 'That request looked wrong. Reload the page and try again.',
  debriefId_required: 'That request looked wrong. Reload the page and try again.',
  message_required: 'Type a message first.',
  message_too_long: 'Keep it under 1,000 characters.',
  not_found: 'That account or debrief was not found.',
  internal_error: 'Coach hit a snag. Try again in a bit.',
  Unauthorized: 'Could not verify your session. Reload the page and try again.',
};
export function chatErrorMessage(err) {
  return ERRORS[err?.code] || err?.message || 'Something went wrong.';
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
