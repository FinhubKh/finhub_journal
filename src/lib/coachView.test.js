import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { COACH_DAILY_MESSAGE_LIMIT as BACKEND_DAILY_MESSAGE_LIMIT, COACH_MAX_MESSAGE_CHARS as BACKEND_MAX_MESSAGE_CHARS } from '../../supabase/functions/_shared/coach/chat.js';
import { MAX_ATTEMPTS as WORKER_MAX_ATTEMPTS } from '../../supabase/functions/_shared/coach/debrief.js';
import {
  analyzeAction, analyzeErrorMessage, analyzeNote, buildChatStarters, canRetry, chatErrorMessage, coachAccountId, COACH_DAILY_CREDITS, COACH_DAILY_MESSAGE_LIMIT, COACH_MAX_CHARS,
  COACH_SEEN_EVENT, COACH_SETTINGS_EVENT, countsAsSeen, creditsLabel,
  dailyArrivalTime, debriefMetrics, DEFAULT_TIMEZONE, debriefView, detectTimezone, enableWithFallback, followedLabel,
  formatDebriefCopyText, formatSignedUsd, gradeTone, isNotOlder, isUnknownTimezone,
  isWorking, MAX_TOTAL_ATTEMPTS, newestWorkingId, orderByIds, parseAdvisorBlocks, periodLabel, saveWithZoneFallback, settingsToSave,
  timezoneFallbackNote, timezoneOptions, tradeDayLabel, zoneDraftFor,
} from './coachView.js';

const migrationSource = () => readFileSync(fileURLToPath(new URL('../../backend/migrations/2026-12-11_ai_coach.sql', import.meta.url)), 'utf8');
const creditsMigration = () => readFileSync(fileURLToPath(new URL('../../backend/migrations/2026-12-12_coach_credits.sql', import.meta.url)), 'utf8');
const sharedSource = (path) => readFileSync(fileURLToPath(new URL(`../../supabase/functions/_shared/${path}`, import.meta.url)), 'utf8');

describe('coachView', () => {
  it('maps grades to badge tones', () => {
    expect(['A', 'B', 'C', 'D', null].map(gradeTone)).toEqual(['good', 'accent', 'warn', 'bad', 'neutral']);
  });

  it('labels daily and weekly periods', () => {
    expect(periodLabel({ kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10' })).toBe('Thu 10 Dec');
    expect(periodLabel({ kind: 'weekly', period_start: '2026-12-07', period_end: '2026-12-11' })).toBe('Week of 7 Dec – 11 Dec');
  });

  it('labels a week that crosses the new year', () => {
    expect(periodLabel({ kind: 'weekly', period_start: '2026-12-29', period_end: '2027-01-02' })).toBe('Week of 29 Dec – 2 Jan');
  });

  it('picks what a card shows', () => {
    expect(debriefView({ status: 'pending', content: null })).toBe('working');
    expect(debriefView({ status: 'running', content: null })).toBe('working');
    expect(debriefView({ status: 'failed', content: null })).toBe('failed');
    expect(debriefView({ status: 'ready', content: { headline: 'h' } })).toBe('ready');
    expect(debriefView({ status: 'stale', content: { headline: 'h' } })).toBe('ready'); // old text while rewriting
  });

  it('shows old text even when the rewrite failed', () => {
    expect(debriefView({ status: 'failed', content: { headline: 'h' } })).toBe('ready');
  });

  it('knows which debriefs the worker is still on', () => {
    expect(['pending', 'running', 'stale'].map((status) => isWorking({ status }))).toEqual([true, true, true]);
    expect(['ready', 'failed'].map((status) => isWorking({ status }))).toEqual([false, false]);
  });

  it('shows a failed no_trades row, which has no text left, as failed with nothing to retry', () => {
    // The worker clears content and grade when a rewrite finds the day's trades gone.
    const gone = { status: 'failed', error: 'no_trades', content: null, grade: null, attempts: 2 };
    expect(debriefView(gone)).toBe('failed');
    expect(isWorking(gone)).toBe(false);
    expect(canRetry(gone)).toBe(false);
  });

  it('allows Retry only while the backend would accept it', () => {
    expect(canRetry({ status: 'failed', error: 'ai_unavailable', attempts: 3 })).toBe(true);
    expect(canRetry({ status: 'failed', error: 'internal' })).toBe(true); // attempts not loaded
    expect(canRetry({ status: 'failed', error: 'no_trades', attempts: 1 })).toBe(false);
    expect(canRetry({ status: 'failed', error: 'internal', attempts: MAX_TOTAL_ATTEMPTS })).toBe(false);
    expect(canRetry({ status: 'failed', error: 'internal', attempts: MAX_TOTAL_ATTEMPTS - 1 })).toBe(true);
    expect(canRetry({ status: 'ready', error: null, attempts: 1 })).toBe(false);
  });

  describe('values the backend also holds', () => {
    it('states the daily chat limit from one constant, equal to the backend\'s', () => {
      expect(COACH_DAILY_MESSAGE_LIMIT).toBe(BACKEND_DAILY_MESSAGE_LIMIT);
      expect(chatErrorMessage({ code: 'coach_daily_limit' })).toContain(`${COACH_DAILY_MESSAGE_LIMIT} AI Advisor messages`);
    });

    it('states the message length limit from one constant, equal to the backend\'s', () => {
      expect(COACH_MAX_CHARS).toBe(BACKEND_MAX_MESSAGE_CHARS);
      expect(chatErrorMessage({ code: 'message_too_long' })).toBe(`Keep it under ${COACH_MAX_CHARS.toLocaleString('en-US')} characters.`);
    });

    it('stops Retry at the attempt count the database enforces (3 from the worker, 3 from Retry)', () => {
      const bound = migrationSource().match(/q\.attempts < (\d+)\s+and q\.error is distinct from 'no_trades'/);
      expect(bound, 'claim_coach_debrief no longer has the Retry bound this test reads').not.toBeNull();
      expect(MAX_TOTAL_ATTEMPTS).toBe(Number(bound[1]));
      expect(MAX_TOTAL_ATTEMPTS).toBe(2 * WORKER_MAX_ATTEMPTS);
    });

    it('states the daily credit limit from one constant, equal to the database\'s', () => {
      const limit = creditsMigration().match(/coach_credit_limit\(\)\s+returns integer\s+language sql\s+immutable\s+as \$\$ select (\d+) \$\$/);
      expect(limit).not.toBeNull();
      expect(COACH_DAILY_CREDITS).toBe(Number(limit[1]));
    });
  });

  describe('newestWorkingId', () => {
    const base = { content: null };
    it('is the id of the newest row while the worker still owes it text', () => {
      expect(newestWorkingId([{ ...base, id: 'a', status: 'pending' }, { ...base, id: 'b', status: 'ready' }])).toBe('a');
      expect(newestWorkingId([{ ...base, id: 'a', status: 'running' }])).toBe('a');
    });

    it('counts a stale row that still has its old text: the rewrite is owed too', () => {
      const stale = { id: 's', status: 'stale', content: { headline: 'old' } };
      expect(debriefView(stale)).toBe('ready'); // so the card keeps showing the old text, with its "updating" note
      expect(newestWorkingId([stale])).toBe('s');
    });

    it('is null for a finished newest row, however old rows below it look, and for no rows', () => {
      expect(newestWorkingId([{ ...base, id: 'a', status: 'ready', content: { headline: 'h' } }, { ...base, id: 'b', status: 'pending' }])).toBeNull();
      expect(newestWorkingId([{ ...base, id: 'a', status: 'failed' }])).toBeNull();
      expect(newestWorkingId([])).toBeNull();
      expect(newestWorkingId(undefined)).toBeNull();
    });
  });

  describe('dailyArrivalTime', () => {
    // The daily for day D is due at the later of 06:00 local on D+1 and 00:00 UTC on D+1 (see enqueue_coach_debriefs).
    const DEC = new Date('2026-12-11T12:00:00Z'); // northern winter, southern summer
    const JUL = new Date('2026-07-01T12:00:00Z');

    it('is the local time of the next UTC midnight for zones east of UTC+6', () => {
      expect(dailyArrivalTime('Asia/Phnom_Penh', DEC)).toBe('07:00');
      expect(dailyArrivalTime('Asia/Bangkok', DEC)).toBe('07:00');
      expect(dailyArrivalTime('Asia/Tokyo', DEC)).toBe('09:00');
      expect(dailyArrivalTime('Pacific/Kiritimati', DEC)).toBe('14:00'); // UTC+14
      expect(dailyArrivalTime('Pacific/Auckland', JUL)).toBe('12:00'); // NZST, UTC+12
    });

    it('is 06:00 where UTC midnight is earlier than that, or the evening before: New York, UTC, UTC+6 and half-hour zones up to +5:45', () => {
      expect(dailyArrivalTime('America/New_York', DEC)).toBe('06:00');
      expect(dailyArrivalTime('America/Los_Angeles', JUL)).toBe('06:00');
      expect(dailyArrivalTime('UTC', DEC)).toBe('06:00');
      expect(dailyArrivalTime('Europe/London', JUL)).toBe('06:00');
      expect(dailyArrivalTime('Asia/Dhaka', DEC)).toBe('06:00'); // UTC+6: both are 06:00
      expect(dailyArrivalTime('Asia/Kolkata', DEC)).toBe('06:00'); // UTC midnight is 05:30 there
      expect(dailyArrivalTime('Asia/Kathmandu', DEC)).toBe('06:00'); // 05:45
    });

    it('keeps half-hour offsets above 06:00', () => {
      expect(dailyArrivalTime('Asia/Yangon', DEC)).toBe('06:30'); // UTC+6:30
      expect(dailyArrivalTime('Australia/Adelaide', DEC)).toBe('10:30'); // ACDT, UTC+10:30
      expect(dailyArrivalTime('Australia/Adelaide', JUL)).toBe('09:30'); // ACST, UTC+9:30
    });

    it('follows daylight saving through the date it is given', () => {
      expect(dailyArrivalTime('Australia/Sydney', DEC)).toBe('11:00'); // AEDT, UTC+11
      expect(dailyArrivalTime('Australia/Sydney', JUL)).toBe('10:00'); // AEST, UTC+10
    });

    it('falls back to 06:00 for an unknown, empty or missing zone, and for an unreadable date', () => {
      expect(dailyArrivalTime('Mars/Base', DEC)).toBe('06:00');
      expect(dailyArrivalTime('UTC+7', DEC)).toBe('06:00');
      expect(dailyArrivalTime('', DEC)).toBe('06:00');
      expect(dailyArrivalTime(undefined, DEC)).toBe('06:00');
      expect(dailyArrivalTime(null, DEC)).toBe('06:00');
      expect(dailyArrivalTime('Asia/Tokyo', new Date('not a date'))).toBe('06:00');
    });

    it('falls back to 06:00 when Intl throws', () => {
      const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
        throw new Error('no Intl here');
      });
      try {
        expect(dailyArrivalTime('Asia/Tokyo', DEC)).toBe('06:00');
      } finally {
        spy.mockRestore();
      }
    });

    it('uses the current date when none is given', () => {
      expect(dailyArrivalTime('Asia/Tokyo')).toBe('09:00');
    });
  });

  describe('zoneDraftFor', () => {
    it('drops the draft when the picked zone is the saved one and nothing else is being saved', () => {
      expect(zoneDraftFor('Asia/Tokyo', null, 'Asia/Tokyo')).toBeNull();
      expect(zoneDraftFor('Asia/Bangkok', null, 'Asia/Tokyo')).toBe('Asia/Bangkok');
    });

    it('keeps the draft when the saved zone is picked back while another zone is being saved, so the save back is queued', () => {
      expect(zoneDraftFor('Asia/Tokyo', 'Asia/Bangkok', 'Asia/Tokyo')).toBe('Asia/Tokyo');
    });

    it('compares with the zone being saved: picking that one needs no further save', () => {
      expect(zoneDraftFor('Asia/Bangkok', 'Asia/Bangkok', 'Asia/Tokyo')).toBeNull();
      expect(zoneDraftFor('UTC', 'Asia/Bangkok', 'Asia/Tokyo')).toBe('UTC');
    });
  });

  it('counts a card as seen when half of it, or half the screen, is showing', () => {
    const entry = (ratio, shown, rootHeight) => ({
      intersectionRatio: ratio,
      intersectionRect: { height: shown },
      rootBounds: rootHeight == null ? null : { height: rootHeight },
    });
    expect(countsAsSeen(entry(0.6, 300, 800))).toBe(true);
    expect(countsAsSeen(entry(0.5, 10, null))).toBe(true);
    expect(countsAsSeen(entry(0.01, 6, 800))).toBe(false); // a sliver at the screen edge
    expect(countsAsSeen(entry(0.3, 400, 800))).toBe(true); // a tall card filling half the screen
    expect(countsAsSeen(entry(0.3, 400, null))).toBe(false); // no root size to compare with
    expect(countsAsSeen(entry(0.3, 399, 800))).toBe(false);
    expect(countsAsSeen(entry(0, 0, 0))).toBe(false); // nothing showing in a zero-size root
  });

  it('puts trades in the order the coach listed them', () => {
    const rows = [{ id: 'c' }, { id: 'x' }, { id: 'a' }, { id: 'b' }];
    expect(orderByIds(rows, ['a', 'b', 'c']).map((t) => t.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(rows.map((t) => t.id)).toEqual(['c', 'x', 'a', 'b']); // input untouched
    expect(orderByIds([], ['a'])).toEqual([]);
  });

  it('labels the last-focus check', () => {
    expect(followedLabel('yes')).toBe('Followed');
    expect(followedLabel('partly')).toBe('Partly followed');
    expect(followedLabel('no')).toBe('Not followed');
    expect(followedLabel('n/a')).toBeNull();
  });

  it('turns function error codes into plain messages', () => {
    expect(chatErrorMessage({ code: 'coach_daily_limit' })).toMatch(/40/);
    expect(chatErrorMessage({ code: 'coach_offline' })).toMatch(/offline/);
    expect(chatErrorMessage({ code: 'message_too_long' })).toMatch(/2,000/);
    expect(chatErrorMessage({ message: 'boom' })).toBe('boom');
  });

  it('copes with empty and unmapped errors', () => {
    expect(chatErrorMessage(null)).toBe('Something went wrong.');
    expect(chatErrorMessage(undefined)).toBe('Something went wrong.');
    expect(chatErrorMessage({})).toBe('Something went wrong.');
    // A PostgREST error keeps its readable message; a code alone says nothing useful.
    expect(chatErrorMessage({ code: '22023', message: 'Unknown timezone: Foo/Bar' })).toBe('Unknown timezone: Foo/Bar');
    expect(chatErrorMessage({ code: 'PGRST301' })).toBe('Something went wrong.');
    // A code the web app does not know yet must not leak through err.message either.
    expect(chatErrorMessage({ code: 'brand_new_code', message: 'brand_new_code' })).toBe('Something went wrong.');
    expect(chatErrorMessage({ message: 'some_new_code' })).toBe('Something went wrong.');
  });

  it('recognises the unknown-timezone error from the settings trigger', () => {
    expect(isUnknownTimezone({ code: '22023' })).toBe(true);
    expect(isUnknownTimezone({ code: 'coach_off' })).toBe(false);
    expect(isUnknownTimezone(null)).toBe(false);
  });

  it('has a plain message for every error code the coach function can send', () => {
    const files = ['coach/routes.js', 'coach/chat.js', 'auth.ts'];
    const codes = new Set();
    for (const file of files) {
      for (const [, , code] of sharedSource(file).matchAll(/\berror:\s*(['"])([^'"]+)\1/g)) codes.add(code);
    }
    // If the pattern ever stops matching, fail loudly instead of passing on an empty list.
    expect([...codes]).toEqual(expect.arrayContaining(['coach_daily_limit', 'coach_offline', 'coach_off', 'bad_request', 'not_found', 'Unauthorized']));
    for (const code of codes) {
      const text = chatErrorMessage({ code, message: code });
      expect(text, code).not.toBe(code);
      expect(text, code).toMatch(/\s/);
    }
  });

  it('falls back to the default timezone when the browser cannot say', () => {
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
      throw new Error('no Intl here');
    });
    try {
      expect(detectTimezone()).toBe(DEFAULT_TIMEZONE);
    } finally {
      spy.mockRestore();
    }
    const empty = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
      return { resolvedOptions: () => ({}) };
    });
    try {
      expect(detectTimezone()).toBe(DEFAULT_TIMEZONE);
    } finally {
      empty.mockRestore();
    }
    expect(typeof detectTimezone()).toBe('string');
  });

  it('lists a short set of zones when the browser has no zone list', () => {
    const original = Intl.supportedValuesOf;
    try {
      Intl.supportedValuesOf = undefined;
      const missing = timezoneOptions('Asia/Phnom_Penh');
      expect(missing.map((o) => o.value)).toEqual(expect.arrayContaining(['Asia/Phnom_Penh', 'Asia/Bangkok', 'UTC']));
      expect(missing.find((o) => o.value === 'Asia/Phnom_Penh').label).toBe('Asia/Phnom Penh');
      expect(timezoneOptions('Etc/Custom')[0]).toEqual({ value: 'Etc/Custom', label: 'Etc/Custom' });

      Intl.supportedValuesOf = () => { throw new RangeError('unsupported'); };
      expect(timezoneOptions('UTC').map((o) => o.value)).toContain('Asia/Singapore');
    } finally {
      Intl.supportedValuesOf = original;
    }
  });

  it('always includes the current timezone in the options', () => {
    const opts = timezoneOptions('Asia/Phnom_Penh');
    expect(opts.some((o) => o.value === 'Asia/Phnom_Penh')).toBe(true);
    expect(timezoneOptions('Etc/Custom').some((o) => o.value === 'Etc/Custom')).toBe(true);
  });

  it('applies an incoming debrief row only when it is not older than the local one', () => {
    const local = { id: 'a', status: 'ready', updated_at: '2026-12-11T10:00:05.000+00:00' };
    expect(isNotOlder({ id: 'a', status: 'running', updated_at: '2026-12-11T10:00:01.000+00:00' }, local)).toBe(false); // a late snapshot
    expect(isNotOlder({ id: 'a', status: 'ready', updated_at: '2026-12-11T10:00:05.000+00:00' }, local)).toBe(true); // same age
    expect(isNotOlder({ id: 'a', status: 'stale', updated_at: '2026-12-11T10:01:00.000+00:00' }, local)).toBe(true);
  });

  it('lets a finished row replace a working one whatever its stamp says', () => {
    // A worker finishing a row just after its claim can carry a stamp that is not later than the claim's.
    const running = { id: 'a', status: 'running', updated_at: '2026-12-11T10:00:05.000+00:00' };
    const older = '2026-12-11T10:00:01.000+00:00';
    expect(isNotOlder({ id: 'a', status: 'ready', updated_at: older }, running)).toBe(true);
    expect(isNotOlder({ id: 'a', status: 'failed', updated_at: older }, running)).toBe(true);
    expect(isNotOlder({ id: 'a', status: 'ready', updated_at: older }, { ...running, status: 'pending' })).toBe(true);
    expect(isNotOlder({ id: 'a', status: 'ready', updated_at: older }, { ...running, status: 'stale' })).toBe(true); // a rewrite in progress
  });

  it('still keeps a finished row against an older working snapshot', () => {
    const ready = { id: 'a', status: 'ready', updated_at: '2026-12-11T10:00:05.000+00:00' };
    const older = '2026-12-11T10:00:01.000+00:00';
    expect(isNotOlder({ id: 'a', status: 'running', updated_at: older }, ready)).toBe(false);
    expect(isNotOlder({ id: 'a', status: 'pending', updated_at: older }, ready)).toBe(false);
    // Two finished rows, or a finished one against a failed one: the timestamps decide.
    expect(isNotOlder({ id: 'a', status: 'failed', updated_at: older }, ready)).toBe(false);
    expect(isNotOlder({ id: 'a', status: 'ready', updated_at: older }, { ...ready, status: 'failed' })).toBe(false);
  });

  it('compares debrief times as instants, not as text', () => {
    // PostgREST and the worker spell the same kind of time differently: "+00:00" vs "Z", with or without fractions.
    const local = { updated_at: '2026-12-11T10:00:05.5+00:00' };
    expect(isNotOlder({ updated_at: '2026-12-11T10:00:05.400Z' }, local)).toBe(false);
    expect(isNotOlder({ updated_at: '2026-12-11T10:00:05.500Z' }, local)).toBe(true);
    expect(isNotOlder({ updated_at: '2026-12-11T17:00:06+07:00' }, local)).toBe(true); // 10:00:06Z
    expect(isNotOlder({ updated_at: '2026-12-11T17:00:04+07:00' }, local)).toBe(false); // 10:00:04Z
  });

  it('applies a debrief row when either side has no usable time', () => {
    const stamped = { updated_at: '2026-12-11T10:00:05+00:00' };
    expect(isNotOlder({ id: 'a', status: 'running' }, stamped)).toBe(true); // an optimistic partial row
    expect(isNotOlder(stamped, { id: 'a' })).toBe(true);
    expect(isNotOlder({}, {})).toBe(true);
    expect(isNotOlder({ updated_at: null }, stamped)).toBe(true);
    expect(isNotOlder({ updated_at: 'not a date' }, stamped)).toBe(true);
    expect(isNotOlder(stamped, { updated_at: 'not a date' })).toBe(true);
  });

  it('words the time zone fallback note for the page it appears on', () => {
    expect(timezoneFallbackNote()).toBe('We set your time zone to Asia/Phnom_Penh. You can change it in Settings.');
    expect(timezoneFallbackNote(DEFAULT_TIMEZONE, { inSettings: true })).toBe('We set your time zone to Asia/Phnom_Penh. You can change it below.');
    expect(timezoneFallbackNote('Asia/Bangkok')).toMatch(/Asia\/Bangkok/);
  });
});

describe('settings saves', () => {
  it('has its own event, apart from the one for marking debriefs seen', () => {
    expect(COACH_SETTINGS_EVENT).toBeTruthy();
    expect(COACH_SETTINGS_EVENT).not.toBe(COACH_SEEN_EVENT);
  });

  it('sends only what changed once a settings row exists', () => {
    const saved = { enabled: true, language: 'en', timezone: 'Asia/Bangkok', saved: true };
    expect(settingsToSave(saved, { language: 'km' })).toEqual({ language: 'km' });
    expect(settingsToSave(saved, { enabled: false })).toEqual({ enabled: false });
    expect(settingsToSave(saved, { enabled: true, timezone: 'UTC' })).toEqual({ enabled: true, timezone: 'UTC' });
  });

  it('sends the whole row on the very first save, so it stores the zone', () => {
    const draft = { enabled: false, language: 'en', timezone: 'Asia/Bangkok', saved: false };
    expect(settingsToSave(draft, { language: 'km' })).toEqual({ enabled: false, language: 'km', timezone: 'Asia/Bangkok' });
    expect(settingsToSave(draft, { enabled: true, timezone: DEFAULT_TIMEZONE })).toEqual({ enabled: true, language: 'en', timezone: DEFAULT_TIMEZONE });
    expect(settingsToSave(null, { language: 'km' })).toEqual({ language: 'km' }); // nothing loaded yet
  });
});

describe('saveWithZoneFallback', () => {
  const rejectsZone = Object.assign(new Error('Unknown timezone: Etc/Weird'), { code: '22023' });

  it('saves a change to something other than the zone with the zone it already has', async () => {
    const save = vi.fn().mockResolvedValue({});
    await expect(saveWithZoneFallback(save, { language: 'km' }, 'Asia/Bangkok')).resolves.toEqual({ fellBack: false });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ language: 'km' });
  });

  it('keeps the change and uses the default zone when the first save is refused for the browser zone', async () => {
    const save = vi.fn().mockRejectedValueOnce(rejectsZone).mockResolvedValueOnce({});
    await expect(saveWithZoneFallback(save, { language: 'km' }, 'Etc/Weird')).resolves.toEqual({ fellBack: true });
    expect(save).toHaveBeenNthCalledWith(2, { language: 'km', timezone: DEFAULT_TIMEZONE });
  });

  it('never swaps in the default zone for a zone the trader picked', async () => {
    const save = vi.fn().mockRejectedValue(rejectsZone);
    await expect(saveWithZoneFallback(save, { timezone: 'Etc/Weird' }, 'Asia/Bangkok')).rejects.toBe(rejectsZone);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('enableWithFallback', () => {
  const rejectsZone = Object.assign(new Error('Unknown timezone: Etc/Weird'), { code: '22023' });

  it('turns the coach on with the zone it already has', async () => {
    const save = vi.fn().mockResolvedValue({ enabled: true });
    await expect(enableWithFallback(save, 'Asia/Bangkok')).resolves.toEqual({ fellBack: false });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ enabled: true });
  });

  it('saves again with the default zone when the database does not know the browser zone', async () => {
    const save = vi.fn().mockRejectedValueOnce(rejectsZone).mockResolvedValueOnce({ enabled: true });
    await expect(enableWithFallback(save, 'Etc/Weird')).resolves.toEqual({ fellBack: true });
    expect(save).toHaveBeenNthCalledWith(1, { enabled: true });
    expect(save).toHaveBeenNthCalledWith(2, { enabled: true, timezone: DEFAULT_TIMEZONE });
  });

  it('does not retry when the default zone was the one refused', async () => {
    const save = vi.fn().mockRejectedValue(rejectsZone);
    await expect(enableWithFallback(save, DEFAULT_TIMEZONE)).rejects.toBe(rejectsZone);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('passes other errors straight through', async () => {
    const offline = Object.assign(new Error('boom'), { code: 'PGRST301' });
    const save = vi.fn().mockRejectedValue(offline);
    await expect(enableWithFallback(save, 'Etc/Weird')).rejects.toBe(offline);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('reports the failure when the second save fails too', async () => {
    const second = new Error('still no');
    const save = vi.fn().mockRejectedValueOnce(rejectsZone).mockRejectedValueOnce(second);
    await expect(enableWithFallback(save, 'Etc/Weird')).rejects.toBe(second);
  });
});

describe('coachAccountId', () => {
  const accounts = [{ id: 'a1' }, { id: 'a2', is_default: true }, { id: 'a3' }];
  const first = [{ id: 'a1' }, { id: 'a2' }];

  it('follows the account the switcher is on', () => {
    expect(coachAccountId({ viewMode: 'account', activeAccountId: 'a3', accounts, picked: 'a1' })).toBe('a3');
  });

  it('in the all-accounts view, opens the default account, else the first one', () => {
    expect(coachAccountId({ viewMode: 'portfolio', activeAccountId: '', accounts })).toBe('a2');
    expect(coachAccountId({ viewMode: 'portfolio', activeAccountId: '', accounts: first })).toBe('a1');
  });

  it('in the all-accounts view, keeps the account picked on the page while it still exists', () => {
    expect(coachAccountId({ viewMode: 'portfolio', accounts, picked: 'a3' })).toBe('a3');
    expect(coachAccountId({ viewMode: 'portfolio', accounts: first, picked: 'gone' })).toBe('a1');
  });

  it('is null with no accounts', () => {
    expect(coachAccountId({ viewMode: 'portfolio', accounts: [] })).toBeNull();
    expect(coachAccountId({ viewMode: 'portfolio' })).toBeNull();
  });
});

describe('analyze a day', () => {
  it('labels the credit counter', () => {
    expect(creditsLabel({ left: 2, limit: 3 })).toBe('2 of 3 analyses left today · resets at midnight');
    expect(creditsLabel({ left: 1, limit: 3 })).toBe('1 of 3 analyses left today · resets at midnight');
    expect(creditsLabel({ left: 0, limit: 3 })).toBe('No analyses left today · back at midnight');
    expect(creditsLabel(null)).toBe('');
  });

  it('falls back to the daily credit constant when the counter has no limit', () => {
    expect(creditsLabel({ left: 2 })).toBe(`2 of ${COACH_DAILY_CREDITS} analyses left today · resets at midnight`);
    expect(creditsLabel({ left: 0 })).toBe('No analyses left today · back at midnight');
  });

  it('labels a trading day with its trade count and whether it has a debrief', () => {
    expect(tradeDayLabel({ day: '2026-12-07', trades: 11, debrief_status: null })).toBe('Mon 7 Dec · 11 trades');
    expect(tradeDayLabel({ day: '2026-12-08', trades: 1, debrief_status: 'ready' })).toBe('Tue 8 Dec · 1 trade · analyzed');
    expect(tradeDayLabel({ day: '2026-12-08', trades: 2, debrief_status: 'stale' })).toBe('Tue 8 Dec · 2 trades · analyzed');
    expect(tradeDayLabel({ day: '2026-12-08', trades: 2, debrief_status: 'pending' })).toBe('Tue 8 Dec · 2 trades');
  });

  it('decides the button for the picked day', () => {
    const credits = { left: 2, limit: 3 };
    expect(analyzeAction({ debrief: null, credits, busy: false })).toEqual({ label: 'Analyze · 1 credit', disabled: false });
    expect(analyzeAction({ debrief: { status: 'ready', content: {} }, credits, busy: false })).toEqual({ label: 'Analyze again · 1 credit', disabled: false });
    expect(analyzeAction({ debrief: { status: 'failed', content: null }, credits, busy: false })).toEqual({ label: 'Analyze · 1 credit', disabled: false });
    expect(analyzeAction({ debrief: null, credits: { left: 0, limit: 3 }, busy: false }).disabled).toBe(true);
    expect(analyzeAction({ debrief: null, credits, busy: true })).toEqual({ label: 'Analyzing…', disabled: true });
    expect(analyzeAction({ debrief: { status: 'running', content: null }, credits, busy: false })).toEqual({ label: 'Writing…', disabled: true });
    expect(analyzeAction({ debrief: null, credits: null, busy: false }).disabled).toBe(true);
  });

  it('lets a trader press Analyze on a row waiting for the worker with no error behind it', () => {
    const credits = { left: 2, limit: 3 };
    expect(analyzeAction({ debrief: { status: 'pending', content: null, error: null }, credits, busy: false })).toEqual({ label: 'Analyze · 1 credit', disabled: false });
    expect(analyzeAction({ debrief: { status: 'stale', content: { headline: 'old' }, error: null }, credits, busy: false })).toEqual({ label: 'Analyze again · 1 credit', disabled: false });
  });

  it('waits while the worker retries a failed write on its own', () => {
    const credits = { left: 2, limit: 3 };
    const retrying = { label: 'Retrying soon…', disabled: true };
    expect(analyzeAction({ debrief: { status: 'pending', content: null, error: 'ai_unavailable' }, credits, busy: false })).toEqual(retrying);
    expect(analyzeAction({ debrief: { status: 'stale', content: { headline: 'old' }, error: 'ai_unavailable' }, credits, busy: false })).toEqual(retrying);
  });

  it('puts busy first, then a running write, then a pending retry', () => {
    const credits = { left: 2, limit: 3 };
    expect(analyzeAction({ debrief: { status: 'running', content: null }, credits, busy: true })).toEqual({ label: 'Analyzing…', disabled: true });
    expect(analyzeAction({ debrief: { status: 'pending', content: null, error: 'ai_unavailable' }, credits, busy: true })).toEqual({ label: 'Analyzing…', disabled: true });
    expect(analyzeAction({ debrief: { status: 'running', content: null, error: 'ai_unavailable' }, credits, busy: false })).toEqual({ label: 'Writing…', disabled: true });
  });

  it('keeps the label of the existing debrief when no credits are left', () => {
    expect(analyzeAction({ debrief: { status: 'ready', content: {} }, credits: { left: 0, limit: 3 }, busy: false }))
      .toEqual({ label: 'Analyze again · 1 credit', disabled: true });
  });

  it('says why an analysis did not happen', () => {
    expect(analyzeErrorMessage({ code: 'no_credits' })).toBe('No analyses left today. Credits reset at midnight.');
    expect(analyzeErrorMessage({ code: 'no_credits', credits: { left: 0 } })).toBe('No analyses left today. Credits reset at midnight.');
    // The day's press cap (refunded presses count) can be hit with credits still showing.
    expect(analyzeErrorMessage({ code: 'no_credits', credits: { left: 1 } })).toBe('You\'ve reached today\'s limit on tries. Back at midnight.');
    expect(analyzeErrorMessage({ code: 'busy' })).toBe('Your AI Advisor is on this day or will retry it shortly. Check back in a few minutes.');
    expect(analyzeErrorMessage({ code: 'bad_day' })).toBe('That day can\'t be analyzed. Pick a day you traded in the last 90 days.');
    expect(analyzeErrorMessage({ code: 'coach_off' })).toBe('Turn AI Advisor on in Settings first.');
    expect(analyzeErrorMessage({ code: 'not_found' })).toBe(chatErrorMessage({ code: 'not_found' }));
    expect(analyzeErrorMessage(new Error('Network down'))).toBe('Network down');
  });

  it('words the note after a press from the stored row and the refund', () => {
    const ready = { status: 'ready', content: { headline: 'h' }, error: null };
    // Written, credit spent: nothing to say.
    expect(analyzeNote({ debrief: ready, refunded: false })).toBe('');
    // Another writer finished the day first, so this press was refunded.
    expect(analyzeNote({ debrief: ready, refunded: true })).toBe('Your credit is back; AI Advisor had already written this day.');
    // Refunded, and the worker will try again.
    const retrying = "AI Advisor didn't finish. Your credit is back; it will try again on its own.";
    expect(analyzeNote({ debrief: { status: 'pending', content: null, error: 'ai_unavailable' }, refunded: true })).toBe(retrying);
    expect(analyzeNote({ debrief: { status: 'stale', content: {}, error: 'ai_unavailable' }, refunded: true })).toBe(retrying);
    // Refunded, and every try is used up.
    expect(analyzeNote({ debrief: { status: 'failed', content: null, error: 'ai_unavailable' }, refunded: true }))
      .toBe("AI Advisor couldn't analyze this day. Your credit is back.");
    // Not refunded, and not written: say it will try again, never that the credit is back.
    const unrefunded = "AI Advisor didn't finish. It will try again on its own.";
    expect(analyzeNote({ debrief: { status: 'pending', content: null, error: 'ai_unavailable' }, refunded: false })).toBe(unrefunded);
    expect(analyzeNote({ debrief: { status: 'failed', content: null, error: 'internal' }, refunded: false })).toBe(unrefunded);
    expect(analyzeNote({ debrief: { ...ready, error: 'ai_unavailable' }, refunded: false })).toBe(unrefunded);
  });

  it('does not call a rewrite that fell back to its old text a new debrief', () => {
    const fellBack = { status: 'ready', content: { headline: 'old' }, error: 'ai_unavailable' };
    expect(analyzeNote({ debrief: fellBack, refunded: true }))
      .toBe("AI Advisor couldn't rewrite this day. Your credit is back; the earlier debrief is still here.");
  });

  it('has a note even when the stored row is missing', () => {
    expect(analyzeNote({ debrief: null, refunded: true })).toBe("AI Advisor didn't finish. Your credit is back; it will try again on its own.");
    expect(analyzeNote({ debrief: undefined, refunded: false })).toBe("AI Advisor didn't finish. It will try again on its own.");
  });

  it('does not read a code off the object prototype', () => {
    for (const code of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      expect(chatErrorMessage({ code }), code).toBe('Something went wrong.');
      expect(analyzeErrorMessage({ code }), code).toBe('Something went wrong.');
    }
  });
});

describe('pro debrief metrics, starters, and structured chat parsing', () => {
  const richDebrief = {
    kind: 'daily',
    period_start: '2026-12-10',
    period_end: '2026-12-10',
    grade: 'C',
    content: {
      headline: 'Early gains erased by late revenge entries',
      explanation: 'Positive start gave back profits after 14:00.',
      main_mistake: 'Revenge entries within 10 minutes of losses.',
      focus_next: 'Stop trading after 3 trades per session.',
    },
    stats_snapshot: {
      period: {
        overview: { trades: 5, wins: 3, losses: 2, win_rate_pct: 60, net_pnl: -85.5, profit_factor: 0.72, expectancy: -17.1 },
        worst_trade: { pnl_usd: -160 },
        by_symbol: [{ name: 'XAUUSD', pnl: -120 }, { name: 'EURUSD', pnl: 34.5 }],
      },
      grade_score: 2,
      grade_reasons: ['expectancy -$17.10 (+0)', 'longest losing streak 2 (+1)', 'biggest loss within 2x (+1)'],
      leaks: {
        alerts: [{ kind: 'revenge', tone: 'bad', label: 'Revenge entries (≤10m): 2 (-$185.00)' }],
      },
    },
  };

  it('extracts metrics, score, and leaks from stats_snapshot', () => {
    expect(formatSignedUsd(120.5)).toBe('+$120.50');
    expect(formatSignedUsd(-45)).toBe('-$45.00');
    expect(formatSignedUsd(0)).toBe('$0.00');
    const m = debriefMetrics(richDebrief);
    expect(m).toMatchObject({
      hasOverview: true,
      netPnl: -85.5,
      trades: 5,
      wins: 3,
      losses: 2,
      winRate: 60,
      profitFactor: 0.72,
      worstLoss: -160,
      gradeScore: 2,
    });
    expect(m.leaksAlerts).toHaveLength(1);
    expect(debriefMetrics({ grade: 'B' })).toBeNull();
  });

  it('builds data-driven starter chips from detected leaks and worst symbols', () => {
    const general = buildChatStarters(null, richDebrief);
    expect(general).toHaveLength(3);
    expect(general[0]).toContain('revenge');
    expect(general[1]).toContain('XAUUSD');

    const thread = buildChatStarters(richDebrief, null);
    expect(thread[0]).toBe('Why this grade?');
    expect(thread[1]).toContain('revenge');
  });

  it('parses advisor plain text into paragraphs and bullet lists safely', () => {
    const blocks = parseAdvisorBlocks('Summary line.\n\n- First leak\n- Second leak\n\nClosing rule.');
    expect(blocks).toEqual([
      { type: 'p', text: 'Summary line.' },
      { type: 'ul', items: ['First leak', 'Second leak'] },
      { type: 'p', text: 'Closing rule.' },
    ]);
  });

  it('formats a clean plain-text copy report', () => {
    const report = formatDebriefCopyText(richDebrief);
    expect(report).toContain('FinHubKH AI Advisor');
    expect(report).toContain('-$85.50');
    expect(report).toContain('Revenge entries');
    expect(report).toContain('Focus next: Stop trading after 3 trades per session.');
  });
});
