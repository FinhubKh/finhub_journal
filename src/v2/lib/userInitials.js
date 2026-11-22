/** Two-letter avatar initials from a display name or an email address. */
export function userInitials(nameOrEmail) {
  const s = String(nameOrEmail ?? '').trim();
  if (!s) return '?';
  const local = s.includes('@') ? s.split('@')[0] : s;
  const parts = local.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : local.slice(0, 2);
  return letters.toUpperCase();
}
