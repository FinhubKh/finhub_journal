import { describe, expect, it } from 'vitest';
import { parseJsonReply, stripFences, validateDebrief } from './validate.js';

const refMap = { T1: 'uuid-a', T2: 'uuid-b' };

function daily(over = {}) {
  return {
    headline: 'NY session ate today',
    explanation: 'Two of three losses came after 21:00.',
    went_well: ['London entries were clean'],
    main_mistake: 'Kept trading gold after two losses',
    followed_last_focus: 'partly',
    focus_next: 'Stop after two losses',
    trade_refs: ['T1', 'T2', 'T1'],
    ...over,
  };
}

describe('parseJsonReply', () => {
  it('reads plain JSON, fenced JSON and JSON with chatter around it', () => {
    expect(parseJsonReply('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonReply('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonReply('Sure! {"a":1} hope it helps')).toEqual({ a: 1 });
  });
  it('returns null for non-JSON', () => {
    expect(parseJsonReply('no json here')).toBeNull();
    expect(parseJsonReply('{broken')).toBeNull();
  });
});

describe('stripFences', () => {
  it('removes code fences around plain text', () => {
    expect(stripFences('```\nhello\n```')).toBe('hello');
    expect(stripFences('  hi ')).toBe('hi');
  });
});

describe('validateDebrief', () => {
  it('accepts a good daily reply and maps refs to unique ids', () => {
    const r = validateDebrief(daily(), { kind: 'daily', refMap, hasPreviousFocus: true });
    expect(r.ok).toBe(true);
    expect(r.value.trade_ids).toEqual(['uuid-a', 'uuid-b']);
    expect(r.value).not.toHaveProperty('trade_refs');
    expect(r.value).not.toHaveProperty('patterns');
  });

  it('rejects unknown trade refs', () => {
    const r = validateDebrief(daily({ trade_refs: ['T9'] }), { kind: 'daily', refMap, hasPreviousFocus: true });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('T9');
  });

  it('rejects missing keys, too many went_well items and a long headline', () => {
    const r = validateDebrief(
      daily({ main_mistake: '', went_well: ['a', 'b', 'c', 'd'], headline: 'x'.repeat(141) }),
      { kind: 'daily', refMap, hasPreviousFocus: true },
    );
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveLength(3);
  });

  it('enforces the n/a rule both ways', () => {
    expect(validateDebrief(daily({ followed_last_focus: 'yes' }), { kind: 'daily', refMap, hasPreviousFocus: false }).ok).toBe(false);
    expect(validateDebrief(daily({ followed_last_focus: 'n/a' }), { kind: 'daily', refMap, hasPreviousFocus: true }).ok).toBe(false);
    expect(validateDebrief(daily({ followed_last_focus: 'n/a' }), { kind: 'daily', refMap, hasPreviousFocus: false }).ok).toBe(true);
  });

  it('accepts followed_last_focus in any case or with spaces and stores it normalised', () => {
    const partly = validateDebrief(daily({ followed_last_focus: 'Partly' }), { kind: 'daily', refMap, hasPreviousFocus: true });
    expect(partly.ok).toBe(true);
    expect(partly.value.followed_last_focus).toBe('partly');
    const na = validateDebrief(daily({ followed_last_focus: ' N/A ' }), { kind: 'daily', refMap, hasPreviousFocus: false });
    expect(na.ok).toBe(true);
    expect(na.value.followed_last_focus).toBe('n/a');
    expect(validateDebrief(daily({ followed_last_focus: 5 }), { kind: 'daily', refMap, hasPreviousFocus: true }).ok).toBe(false);
    expect(validateDebrief(daily({ followed_last_focus: undefined }), { kind: 'daily', refMap, hasPreviousFocus: true }).ok).toBe(false);
  });

  it('requires 2-4 patterns and week_vs_baseline on weekly debriefs', () => {
    const opts = { kind: 'weekly', refMap, hasPreviousFocus: true };
    expect(validateDebrief(daily(), opts).ok).toBe(false);
    const r = validateDebrief(daily({ patterns: ['p1', 'p2'], week_vs_baseline: 'Better than usual' }), opts);
    expect(r.ok).toBe(true);
    expect(r.value.patterns).toEqual(['p1', 'p2']);
  });

  it('rejects a non-object', () => {
    expect(validateDebrief(null, { kind: 'daily', refMap, hasPreviousFocus: false }).ok).toBe(false);
  });
});
