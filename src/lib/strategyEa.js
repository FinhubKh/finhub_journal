/**
 * Expert Advisor (EA) files attached to a Strategy Lab strategy.
 * One EA per strategy, stored privately at {user_id}/{backtest_id}/{file name}.
 */

export const EA_BUCKET = 'strategy-eas';
export const EA_MAX_BYTES = 10 * 1024 * 1024;
export const EA_EXTENSIONS = ['ex5', 'mq5', 'ex4', 'mq4'];
export const EA_ACCEPT = EA_EXTENSIONS.map((ext) => `.${ext}`).join(',');

export function eaExtension(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

/** Throws a user-facing message when the file can't be used as an EA. */
export function validateEaFile(file) {
  if (!file) throw new Error('No file selected.');
  if (!EA_EXTENSIONS.includes(eaExtension(file.name))) {
    throw new Error('Upload an MT5 or MT4 Expert Advisor (.ex5, .mq5, .ex4 or .mq4).');
  }
  if (!file.size) throw new Error('That file is empty.');
  if (file.size > EA_MAX_BYTES) throw new Error('EA file must be under 10 MB.');
}

/** Storage-safe file name that keeps the extension: "My EA v2 (final).ex5" → "My_EA_v2_final.ex5". */
export function safeEaFileName(name) {
  const ext = eaExtension(name);
  const stem = String(name || '')
    .replace(/\.[^.]*$/, '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 80);
  return `${stem || 'expert-advisor'}.${ext}`;
}

export function eaFolder(userId, backtestId) {
  return `${userId}/${backtestId}`;
}

export function eaPath(userId, backtestId, fileName) {
  return `${eaFolder(userId, backtestId)}/${safeEaFileName(fileName)}`;
}

/** "1.2 MB", "340 KB", "512 B". */
export function fmtFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** The newest real file from a Storage list response, as { name, path, size, updatedAt }, or null. */
export function pickEaFile(objects, folder) {
  const files = (Array.isArray(objects) ? objects : [])
    .filter((o) => o?.id && o.name && EA_EXTENSIONS.includes(eaExtension(o.name)));
  if (!files.length) return null;
  const newest = files.reduce((a, b) => (String(b.updated_at || '') > String(a.updated_at || '') ? b : a));
  return {
    name: newest.name,
    path: `${folder}/${newest.name}`,
    size: Number(newest.metadata?.size) || 0,
    updatedAt: newest.updated_at || newest.created_at || null,
  };
}
