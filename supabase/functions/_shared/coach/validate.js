/** Checks a model reply before it is stored (spec: "Validation"). */
import { factCheck } from './factcheck.js';

const FOCUS_VALUES = ['yes', 'partly', 'no', 'n/a'];
export const HEADLINE_MAX = 140;

/** At most `max` code points (not UTF-16 units, so a surrogate pair is never cut in two), without a space left at the cut. */
function clip(text, max) {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('').trimEnd() : text;
}

/** Auto-calm stray exclamation marks instead of wasting an LLM retry over punctuation. */
function calmPunctuation(text) {
  return String(text || '').trim().replace(/!+/g, '.').replace(/\.\./g, '.');
}

export function stripFences(text) {
  return String(text || '').trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '').trim();
}

export function parseJsonReply(text) {
  const raw = stripFences(text);
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * `trades` (the prompt's trade rows) and `symbols` (every other symbol the prompt showed) turn on the invented-trade check
 * (factcheck.js); without `trades` it is skipped. `grade` activates anti-contradiction checks against passed criteria.
 */
export function validateDebrief(obj, { kind, refMap, hasPreviousFocus, trades = null, symbols = [], grade = null }) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, errors: ['reply is not a JSON object'] };
  }
  const errors = [];
  const str = (key) => {
    const v = obj[key];
    if (typeof v !== 'string' || !v.trim()) errors.push(`${key} must be a non-empty string`);
  };
  const list = (key, min, max) => {
    const v = obj[key];
    if (!Array.isArray(v) || v.length < min || v.length > max || v.some((x) => typeof x !== 'string' || !x.trim())) {
      errors.push(`${key} must have ${min} to ${max} non-empty strings`);
    }
  };

  str('headline'); // a long one is trimmed below, not rejected: the model counts characters badly, Khmer especially
  str('explanation');
  str('main_mistake');
  str('focus_next');
  list('went_well', 1, 3);

  // The model may capitalise it or pad it with spaces, especially when writing Khmer.
  const followed = String(obj.followed_last_focus ?? '').trim().toLowerCase();
  if (!FOCUS_VALUES.includes(followed)) {
    errors.push('followed_last_focus must be yes, partly, no or n/a');
  } else if (!hasPreviousFocus && followed !== 'n/a') {
    errors.push('followed_last_focus must be "n/a" because there is no previous focus');
  } else if (hasPreviousFocus && followed === 'n/a') {
    errors.push('followed_last_focus must be yes, partly or no because there is a previous focus');
  }

  const refs = Array.isArray(obj.trade_refs) ? obj.trade_refs : null;
  if (!refs) {
    errors.push('trade_refs must be an array');
  } else {
    const unknown = refs.filter((r) => !Object.hasOwn(refMap, r));
    if (unknown.length) errors.push(`unknown trade refs: ${unknown.join(', ')}`);
  }

  if (kind === 'weekly') {
    list('patterns', 2, 4);
    str('week_vs_baseline');
  }

  if (errors.length) return { ok: false, errors };

  const value = {
    headline: clip(calmPunctuation(obj.headline), HEADLINE_MAX),
    explanation: calmPunctuation(obj.explanation),
    went_well: obj.went_well.map((s) => calmPunctuation(s)),
    main_mistake: calmPunctuation(obj.main_mistake),
    followed_last_focus: followed,
    focus_next: calmPunctuation(obj.focus_next),
    trade_ids: [...new Set(refs.map((r) => refMap[r]))],
  };
  if (kind === 'weekly') {
    value.patterns = obj.patterns.map((s) => calmPunctuation(s));
    value.week_vs_baseline = calmPunctuation(obj.week_vs_baseline);
  }
  if (trades) {
    const texts = [value.headline, value.explanation, ...value.went_well, value.main_mistake, value.focus_next,
      ...(value.patterns || []), value.week_vs_baseline];
    const invented = factCheck(texts, trades, { symbols, refs: Object.keys(refMap || {}), grade });
    if (invented.length) return { ok: false, errors: invented };
  }
  return { ok: true, value };
}

export function validatePlaybookMemo(obj, { symbols = [] } = {}) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, errors: ['reply is not a JSON object'] };
  }
  const errors = [];
  const str = (key) => {
    const v = obj[key];
    if (typeof v !== 'string' || !v.trim()) errors.push(`${key} must be a non-empty string`);
  };
  str('headline');
  str('executive_summary');
  str('top_priority_rule');
  str('prop_verdict');
  if (errors.length) return { ok: false, errors };

  const cleanList = (arr) => (Array.isArray(arr) ? arr.map((x) => calmPunctuation(x)).filter(Boolean).slice(0, 4) : []);
  const value = {
    headline: clip(calmPunctuation(obj.headline), 120),
    executive_summary: calmPunctuation(obj.executive_summary),
    trade_more: cleanList(obj.trade_more),
    stop_doing: cleanList(obj.stop_doing),
    top_priority_rule: calmPunctuation(obj.top_priority_rule),
    prop_verdict: calmPunctuation(obj.prop_verdict),
  };

  const texts = [
    value.headline,
    value.executive_summary,
    ...value.trade_more,
    ...value.stop_doing,
    value.top_priority_rule,
    value.prop_verdict,
  ];
  const problems = factCheck(texts, [], { symbols });
  if (problems.length) return { ok: false, errors: problems };
  return { ok: true, value };
}
