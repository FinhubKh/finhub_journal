/** Turns a chat question into the trades to load: a date range and/or account symbols. */
import { addDaysIso } from './dates.js';

// Full names plus the unambiguous short forms. "sun", "mon", "wed" and "sat" are left out on
// purpose: they read as ordinary words ("I sat out", "c'mon").
const WEEKDAYS = {
  sunday: 0, monday: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6,
};
const WEEKDAY_RE = /\b(?:(last)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|tues|tue|thurs|thur|thu|fri)\b/;
// Khmer for week is spelled with either ្ត (U+178F) or ្ដ (U+178A); អាទិត្យ is the other word for it.
const LAST_WEEK_RE = /\blast week\b|សប្[តដ]ាហ៍មុន|អាទិត្យមុន/;
const THIS_WEEK_RE = /\bthis week\b|សប្[តដ]ាហ៍នេះ|អាទិត្យនេះ/;
const SYMBOL_ALIASES = { gold: 'XAU', 'មាស': 'XAU', silver: 'XAG' };
// The currency word in "I lost 50 usd" must not select USDJPY.
const IGNORED_BASES = new Set(['usd']);

function dow(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

function mondayOf(iso) {
  return addDaysIso(iso, -((dow(iso) + 6) % 7));
}

function isRealDate(iso) {
  try {
    return addDaysIso(iso, 0) === iso;
  } catch {
    return false;
  }
}

function parseRange(lower, today) {
  const iso = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso && isRealDate(iso[1])) return { from: iso[1], to: iso[1] };
  if (/\btoday\b|ថ្ងៃនេះ/.test(lower)) return { from: today, to: today };
  if (/\byesterday\b|ម្សិលមិញ/.test(lower)) {
    const y = addDaysIso(today, -1);
    return { from: y, to: y };
  }
  if (LAST_WEEK_RE.test(lower)) {
    const mon = addDaysIso(mondayOf(today), -7);
    return { from: mon, to: addDaysIso(mon, 6) };
  }
  if (THIS_WEEK_RE.test(lower)) return { from: mondayOf(today), to: today };
  const day = lower.match(WEEKDAY_RE);
  if (day) {
    let back = (dow(today) - WEEKDAYS[day[2]] + 7) % 7;
    if (day[1] && back === 0) back = 7; // "last friday" on a Friday means a week ago
    const d = addDaysIso(today, -back);
    return { from: d, to: d };
  }
  return null;
}

function symbolCore(symbol) {
  return String(symbol || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
}

/** Lower-case words of the question, plus every adjacent pair joined ("eur/usd" becomes "eurusd"). */
function symbolCandidates(lower) {
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const pairs = tokens.slice(1).map((t, i) => tokens[i] + t);
  return { tokens: new Set(tokens), cores: new Set([...tokens, ...pairs].map((t) => t.slice(0, 6))) };
}

export function parseQuestion(text, { today, symbols = [] }) {
  const lower = String(text || '').toLowerCase();
  const { tokens, cores } = symbolCandidates(lower);
  const found = new Set();
  for (const s of symbols) {
    const core = symbolCore(s);
    if (core.length < 3) continue;
    // Whole words only: the symbol, or (for a 6-letter pair) its 3-letter base like "xau" or "btc".
    const base = /^[a-z]{6}$/.test(core) ? core.slice(0, 3) : null;
    if (cores.has(core) || (base && !IGNORED_BASES.has(base) && tokens.has(base))) found.add(s);
  }
  for (const [alias, prefix] of Object.entries(SYMBOL_ALIASES)) {
    // English aliases are whole words; Khmer has no word spaces, so it is a plain substring.
    if (!(/^[a-z]+$/.test(alias) ? tokens.has(alias) : lower.includes(alias))) continue;
    for (const s of symbols) if (String(s).toUpperCase().startsWith(prefix)) found.add(s);
  }
  return { range: parseRange(lower, today), symbols: symbols.filter((s) => found.has(s)) };
}
