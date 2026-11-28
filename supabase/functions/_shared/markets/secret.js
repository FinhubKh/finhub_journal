/**
 * The scheduled jobs call the sync functions with an `x-sync-secret` header (the value of the
 * MARKETS_SYNC_SECRET function secret). Constant-time compare; an unset secret refuses all calls.
 */
export function secretMatches(given, expected) {
  const a = String(given ?? '');
  const b = String(expected ?? '');
  if (!b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
