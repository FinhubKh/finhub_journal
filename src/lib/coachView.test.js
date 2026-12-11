import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  canRetry, chatErrorMessage, countsAsSeen, DEFAULT_TIMEZONE, debriefView, detectTimezone, followedLabel, gradeTone,
  isUnknownTimezone, isWorking, orderByIds, periodLabel, timezoneOptions,
} from './coachView.js';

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

  it('allows Retry only while the backend would accept it', () => {
    expect(canRetry({ status: 'failed', error: 'ai_unavailable', attempts: 3 })).toBe(true);
    expect(canRetry({ status: 'failed', error: 'internal' })).toBe(true); // attempts not loaded
    expect(canRetry({ status: 'failed', error: 'no_trades', attempts: 1 })).toBe(false);
    expect(canRetry({ status: 'failed', error: 'internal', attempts: 6 })).toBe(false);
    expect(canRetry({ status: 'ready', error: null, attempts: 1 })).toBe(false);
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
    expect(chatErrorMessage({ code: 'message_too_long' })).toMatch(/1,000/);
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

  it('never shows a raw error code the coach function can return', () => {
    const codes = [
      'coach_disabled', 'coach_off', 'bad_request', 'not_found', 'message_required',
      'accountId_required', 'debriefId_required', 'internal_error', 'Unauthorized',
    ];
    for (const code of codes) {
      const text = chatErrorMessage({ code, message: code });
      expect(text).not.toBe(code);
      expect(text).toMatch(/\s/);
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
});
