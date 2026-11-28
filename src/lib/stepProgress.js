/** "Step 2 of 5" / "40%" for a progress header. `index` is 0-based. */
export function stepProgress(index, total) {
  const pct = total > 0 ? ((index + 1) / total) * 100 : 0;
  return { label: `Step ${index + 1} of ${total}`, percent: `${Math.round(pct)}%` };
}

/**
 * Moving from step `current` to `next`: `{ index, direction }` (direction 1 forward, -1 back),
 * or null when `next` is out of range or already the current step.
 */
export function stepMove(current, next, total) {
  if (next < 0 || next >= total || next === current) return null;
  return { index: next, direction: next > current ? 1 : -1 };
}
