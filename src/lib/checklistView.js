/** Steps grouped by section in first-seen order: [[section, steps[]], …]. */
export function groupStepsBySection(steps) {
  // A Map keeps insertion order for every key (a plain object would move numeric-looking names first).
  const map = new Map();
  for (const step of steps || []) {
    if (!map.has(step.section)) map.set(step.section, []);
    map.get(step.section).push(step);
  }
  return [...map.entries()];
}

export function checklistProgress(total, done) {
  return {
    pct: total > 0 ? Math.round((done / total) * 100) : 0,
    complete: total > 0 && done === total,
  };
}

/** A new set with `id` toggled; `checked` tells whether it is now ticked. */
export function toggleChecked(set, id) {
  const next = new Set(set);
  const checked = !next.has(id);
  if (checked) next.add(id);
  else next.delete(id);
  return { next, checked };
}

/** { values } with trimmed fields, or { error } (classic wording). */
export function validateStep({ section, title } = {}) {
  const sec = String(section || '').trim();
  const tit = String(title || '').trim();
  if (!sec || !tit) return { error: 'Please fill in both section and title.' };
  return { values: { section: sec, title: tit } };
}

export function deleteStepPrompt(step) {
  return {
    title: 'Delete checklist step?',
    message: `"${step.title}" will be removed.`,
    confirmLabel: 'Delete',
  };
}

export const MARKET_SYMBOLS = Object.freeze([
  { id: 'XAUUSD', tv: 'OANDA:XAUUSD', label: 'XAUUSD' },
  { id: 'EURUSD', tv: 'OANDA:EURUSD', label: 'EURUSD' },
  { id: 'GBPUSD', tv: 'OANDA:GBPUSD', label: 'GBPUSD' },
  { id: 'USDJPY', tv: 'OANDA:USDJPY', label: 'USDJPY' },
  { id: 'NAS100', tv: 'OANDA:NAS100USD', label: 'NAS100' },
  { id: 'US30', tv: 'OANDA:US30USD', label: 'US30' },
]);

export const DEFAULT_SYMBOL = 'XAUUSD';

export function isMarketSymbol(id) {
  return MARKET_SYMBOLS.some((s) => s.id === id);
}

export function marketSymbol(id) {
  return MARKET_SYMBOLS.find((s) => s.id === id) || MARKET_SYMBOLS[0];
}
