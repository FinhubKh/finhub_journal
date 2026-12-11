import { describe, expect, it } from 'vitest';
import {
  chatErrorMessage, debriefView, followedLabel, gradeTone, periodLabel, timezoneOptions,
} from './coachView.js';

describe('coachView', () => {
  it('maps grades to badge tones', () => {
    expect(['A', 'B', 'C', 'D', null].map(gradeTone)).toEqual(['good', 'accent', 'warn', 'bad', 'neutral']);
  });

  it('labels daily and weekly periods', () => {
    expect(periodLabel({ kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10' })).toBe('Thu 10 Dec');
    expect(periodLabel({ kind: 'weekly', period_start: '2026-12-07', period_end: '2026-12-11' })).toBe('Week of 7 Dec – 11 Dec');
  });

  it('picks what a card shows', () => {
    expect(debriefView({ status: 'pending', content: null })).toBe('working');
    expect(debriefView({ status: 'running', content: null })).toBe('working');
    expect(debriefView({ status: 'failed', content: null })).toBe('failed');
    expect(debriefView({ status: 'ready', content: { headline: 'h' } })).toBe('ready');
    expect(debriefView({ status: 'stale', content: { headline: 'h' } })).toBe('ready'); // old text while rewriting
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

  it('always includes the current timezone in the options', () => {
    const opts = timezoneOptions('Asia/Phnom_Penh');
    expect(opts.some((o) => o.value === 'Asia/Phnom_Penh')).toBe(true);
    expect(timezoneOptions('Etc/Custom').some((o) => o.value === 'Etc/Custom')).toBe(true);
  });
});
