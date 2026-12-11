/** Turns a chat question into the trades to load: a date range and/or account symbols. */
import { addDaysIso } from './dates.js';

const WEEKDAYS = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};
const WEEKDAY_RE = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)\b/;
const SYMBOL_ALIASES = { gold: 'XAU', 'មាស': 'XAU', silver: 'XAG' };

function dow(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

function mondayOf(iso) {
  return addDaysIso(iso, -((dow(iso) + 6) % 7));
}

function parseRange(lower, today) {
  const iso = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return { from: iso[1], to: iso[1] };
  if (/\btoday\b|ថ្ងៃនេះ/.test(lower)) return { from: today, to: today };
  if (/\byesterday\b|ម្សិលមិញ/.test(lower)) {
    const y = addDaysIso(today, -1);
    return { from: y, to: y };
  }
  if (/\blast week\b|សប្តាហ៍មុន/.test(lower)) {
    const mon = addDaysIso(mondayOf(today), -7);
    return { from: mon, to: addDaysIso(mon, 6) };
  }
  if (/\bthis week\b|សប្តាហ៍នេះ/.test(lower)) return { from: mondayOf(today), to: today };
  const day = lower.match(WEEKDAY_RE);
  if (day) {
    const back = (dow(today) - WEEKDAYS[day[1]] + 7) % 7;
    const d = addDaysIso(today, -back);
    return { from: d, to: d };
  }
  return null;
}

function symbolCore(symbol) {
  return String(symbol || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
}

export function parseQuestion(text, { today, symbols = [] }) {
  const lower = String(text || '').toLowerCase();
  const found = new Set();
  for (const s of symbols) {
    const core = symbolCore(s);
    if (core.length >= 3 && lower.includes(core)) found.add(s);
  }
  for (const [alias, prefix] of Object.entries(SYMBOL_ALIASES)) {
    if (!lower.includes(alias)) continue;
    for (const s of symbols) if (String(s).toUpperCase().startsWith(prefix)) found.add(s);
  }
  return { range: parseRange(lower, today), symbols: symbols.filter((s) => found.has(s)) };
}
