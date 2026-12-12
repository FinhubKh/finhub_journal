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

  it('rejects missing keys and too many went_well items', () => {
    const r = validateDebrief(
      daily({ main_mistake: '', went_well: ['a', 'b', 'c', 'd'] }),
      { kind: 'daily', refMap, hasPreviousFocus: true },
    );
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveLength(2);
  });

  it('still rejects a missing or blank headline', () => {
    for (const headline of [undefined, '', '   ', 7]) {
      const r = validateDebrief(daily({ headline }), { kind: 'daily', refMap, hasPreviousFocus: true });
      expect(r.ok).toBe(false);
      expect(r.errors.join()).toContain('headline');
    }
  });

  describe('a long headline', () => {
    const opts = { kind: 'daily', refMap, hasPreviousFocus: true };

    it('is trimmed to 140 characters instead of rejecting the reply', () => {
      const r = validateDebrief(daily({ headline: `  ${'x'.repeat(141)}  ` }), opts);
      expect(r.ok).toBe(true);
      expect(r.value.headline).toBe('x'.repeat(140));
    });

    it('is kept whole at exactly 140 characters', () => {
      const r = validateDebrief(daily({ headline: 'y'.repeat(140) }), opts);
      expect(r.value.headline).toBe('y'.repeat(140));
    });

    it('is trimmed on code points, never in the middle of a surrogate pair', () => {
      const r = validateDebrief(daily({ headline: '😀'.repeat(141) }), opts);
      expect(r.ok).toBe(true);
      expect(Array.from(r.value.headline)).toHaveLength(140);
      expect(r.value.headline).toBe('😀'.repeat(140));
      expect(r.value.headline).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    });

    it('trims a Khmer headline on code points and drops a space left at the cut', () => {
      const word = Array.from('ការជួញដូរ'.repeat(20)).slice(0, 139).join(''); // 139 Khmer code points
      expect(word.length).toBe(139); // all in the BMP: one UTF-16 unit each
      const r = validateDebrief(daily({ headline: `${word} ការជួញដូរ` }), opts); // code point 140 is the space
      expect(r.ok).toBe(true);
      expect(r.value.headline).toBe(word);
    });

    it('does not hide other errors', () => {
      const r = validateDebrief(daily({ headline: 'x'.repeat(500), main_mistake: '' }), opts);
      expect(r.ok).toBe(false);
      expect(r.errors).toHaveLength(1);
      expect(r.errors[0]).toContain('main_mistake');
    });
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

describe('validateDebrief: invented trades', () => {
  const trades = [{ ref: 'T1', open: '2026-12-07 00:55', close: '2026-12-07 01:12', symbol: 'BTCUSD', direction: 'buy' }];
  const opts = { kind: 'daily', refMap, hasPreviousFocus: true, trades };

  it('rejects a reply that describes a trade the data does not have', () => {
    const r = validateDebrief(daily({ main_mistake: 'The 21:40 XAUUSD short cost you $6724.' }), opts);
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toContain('21:40 XAUUSD');
  });

  it('accepts a reply that describes the trade from its own row', () => {
    const r = validateDebrief(daily({ main_mistake: 'The 00:55 BTCUSD buy cost you $6724.' }), opts);
    expect(r.ok).toBe(true);
  });

  it('checks every text field, weekly ones included', () => {
    const weekly = (over) => daily({ patterns: ['Buys beat sells', 'Asia was green'], week_vs_baseline: 'Worse than usual.', ...over });
    const wOpts = { ...opts, kind: 'weekly' };
    expect(validateDebrief(weekly({}), wOpts).ok).toBe(true);
    for (const over of [
      { headline: 'EURUSD hurt' }, { explanation: 'EURUSD hurt' }, { went_well: ['EURUSD was fine'] },
      { focus_next: 'Skip EURUSD' }, { patterns: ['EURUSD again', 'x'] }, { week_vs_baseline: 'EURUSD worse' },
    ]) {
      expect(validateDebrief(weekly(over), wOpts).ok).toBe(false);
    }
  });

  it('accepts a symbol known only from the stats (the trade list is capped)', () => {
    const r = validateDebrief(daily({ went_well: ['XAUUSD was green'] }), { ...opts, symbols: ['XAUUSDc'] });
    expect(r.ok).toBe(true);
  });

  it('skips the check when no trades are given', () => {
    expect(validateDebrief(daily({ main_mistake: 'The 21:40 XAUUSD short' }), { kind: 'daily', refMap, hasPreviousFocus: true }).ok).toBe(true);
  });
});
