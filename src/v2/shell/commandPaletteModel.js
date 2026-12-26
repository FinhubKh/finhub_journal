/**
 * Pure filtering & ranking helpers for the V2 ⌘K Command Palette.
 */

function scoreItem(item, tokens, rawQuery) {
  const label = String(item.label || '').toLowerCase();
  const group = String(item.group || '').toLowerCase();
  const keywords = String(item.keywords || '').toLowerCase();
  const haystack = `${label} ${group} ${keywords}`;

  for (const tok of tokens) {
    if (!haystack.includes(tok)) return -1;
  }

  let score = 0;
  if (label === rawQuery) score += 120;
  else if (label.startsWith(rawQuery)) score += 80;
  else if (label.includes(rawQuery)) score += 50;
  else if (group.includes(rawQuery)) score += 25;
  else score += 10;

  return score;
}

/**
 * Filters and ranks command palette entries by query tokens.
 * Preserves category & original ordering when query is blank or scores tie.
 */
export function filterCommands(items, query) {
  const raw = String(query || '').trim().toLowerCase();
  if (!raw) return items;
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (!tokens.length) return items;

  const scored = [];
  for (let i = 0; i < items.length; i += 1) {
    const score = scoreItem(items[i], tokens, raw);
    if (score >= 0) scored.push({ item: items[i], score, idx: i });
  }

  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  return scored.map((entry) => entry.item);
}

/**
 * Groups an ordered list of command items by `category` preserving first-seen category order.
 */
export function groupCommands(items) {
  const byCategory = new Map();
  for (const item of items) {
    const cat = item.category || 'Results';
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(item);
  }
  return [...byCategory.entries()].map(([category, list]) => ({ category, items: list }));
}
