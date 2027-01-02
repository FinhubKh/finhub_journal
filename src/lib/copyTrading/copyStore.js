/**
 * User-scoped persistence for Desk Multi-Account Terminal Sessions & Copy Trader.
 * - Unified unlocked MT5 session handles (opaque random tokens ONLY — NEVER passwords!) live in
 *   localStorage so sessions survive tab switches/reopens and 1-click account switching is instant.
 * - Copy routes, open ticket links, fast-mode flag, global pause flag, and recent activity cache
 *   live in localStorage and sync automatically with Supabase `copy_routes` & `copy_links`.
 */
import { getUserId } from '../../api/auth';

const ROUTES_PREFIX = 'finhub:v2:copy_routes_v1:';
const LINKS_PREFIX = 'finhub:v2:copy_links_v1:';
const ACTIVITY_PREFIX = 'finhub:v2:copy_activity_v1:';
const PAUSED_PREFIX = 'finhub:v2:copy_paused_v1:';
const PAUSED_IDS_PREFIX = 'finhub:v2:copy_paused_ids_v1:';
const FAST_MODE_PREFIX = 'finhub:v2:copy_fast_mode_v1:';
const TERMINAL_POOL_PREFIX = 'finhub:mt5_terminal_pool_v2:';

// Legacy sessionStorage keys (read-once migration so live users stay seamlessly connected)
const LEGACY_MASTER_SESSION_KEY = 'finhub:mt5_terminal_session_v1';
const LEGACY_COPIER_SESSIONS_KEY = 'finhub:mt5_copier_sessions_v1';

export const COPY_STORE_EVENT = 'finhub:copy-store-updated';

const MAX_ACTIVITY_ITEMS = 60;
const LINK_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function emitUpdate() {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(COPY_STORE_EVENT));
    }
  } catch {
    /* non-browser env */
  }
}

function readJson(storage, key, fallback) {
  try {
    if (!storage) return fallback;
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  try {
    if (!storage) return;
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode / quota */
  }
}

function ls() {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

function ss() {
  return typeof window !== 'undefined' ? window.sessionStorage : null;
}

function uid() {
  return getUserId() || '';
}

function sanitizeSessionEntry(raw) {
  if (!raw?.token || !raw?.terminalAccountId) return null;
  return {
    token: String(raw.token),
    terminalAccountId: String(raw.terminalAccountId),
    accountName: String(raw.accountName || ''),
    login: raw.login || '',
    server: String(raw.server || ''),
    tradeMode: String(raw.tradeMode || 'unknown'),
    balance: Number(raw.balance) || 0,
    equity: Number(raw.equity) || Number(raw.balance) || 0,
    currency: String(raw.currency || 'USD'),
    unlockedAt: Number(raw.unlockedAt) || Date.now(),
  };
}

/**
 * Read the unified multi-account unlocked session pool for the current user:
 * { activeAccountId: string, sessions: { [terminalAccountId]: SessionEntry } }.
 * Automatically imports any legacy sessionStorage master/copier handles once.
 */
export function readTerminalSessionPool() {
  const id = uid();
  if (!id) return { activeAccountId: '', sessions: {} };

  const stored = readJson(ls(), `${TERMINAL_POOL_PREFIX}${id}`, null);
  const sessions = {};
  if (stored?.sessions && typeof stored.sessions === 'object') {
    for (const [accId, entry] of Object.entries(stored.sessions)) {
      const clean = sanitizeSessionEntry({ ...entry, terminalAccountId: entry?.terminalAccountId || accId });
      if (clean) sessions[clean.terminalAccountId] = clean;
    }
  }

  let activeAccountId = String(stored?.activeAccountId || '');
  let migrated = false;

  // One-time migration from legacy sessionStorage keys
  const legMaster = readJson(ss(), LEGACY_MASTER_SESSION_KEY, null);
  if (legMaster?.token && legMaster.userId === id && legMaster.terminalAccountId && !sessions[legMaster.terminalAccountId]) {
    const clean = sanitizeSessionEntry(legMaster);
    if (clean) {
      sessions[clean.terminalAccountId] = clean;
      if (!activeAccountId) activeAccountId = clean.terminalAccountId;
      migrated = true;
    }
  }
  const legCopiers = readJson(ss(), LEGACY_COPIER_SESSIONS_KEY, null);
  if (legCopiers?.userId === id && legCopiers.sessions && typeof legCopiers.sessions === 'object') {
    for (const [accId, entry] of Object.entries(legCopiers.sessions)) {
      if (sessions[accId]) continue;
      const clean = sanitizeSessionEntry({ ...entry, terminalAccountId: entry?.terminalAccountId || accId });
      if (clean) {
        sessions[clean.terminalAccountId] = clean;
        migrated = true;
      }
    }
  }

  if (activeAccountId && !sessions[activeAccountId]) {
    activeAccountId = Object.keys(sessions)[0] || '';
  }

  if (migrated) {
    writeJson(ls(), `${TERMINAL_POOL_PREFIX}${id}`, { activeAccountId, sessions });
    try {
      ss()?.removeItem(LEGACY_MASTER_SESSION_KEY);
      ss()?.removeItem(LEGACY_COPIER_SESSIONS_KEY);
    } catch {
      /* ignore */
    }
  }

  return { activeAccountId, sessions };
}

export function writeTerminalSessionPool({ activeAccountId = '', sessions = {} }) {
  const id = uid();
  if (!id) return;
  const cleanSessions = {};
  for (const [accId, entry] of Object.entries(sessions || {})) {
    const clean = sanitizeSessionEntry({ ...entry, terminalAccountId: entry?.terminalAccountId || accId });
    if (clean) cleanSessions[clean.terminalAccountId] = clean;
  }
  const validActive = activeAccountId && cleanSessions[activeAccountId]
    ? activeAccountId
    : (Object.keys(cleanSessions)[0] || '');

  writeJson(ls(), `${TERMINAL_POOL_PREFIX}${id}`, {
    activeAccountId: validActive,
    sessions: cleanSessions,
  });
  emitUpdate();
}

export function upsertTerminalPoolSession(entry, { makeActive = false } = {}) {
  const clean = sanitizeSessionEntry(entry);
  if (!clean) return readTerminalSessionPool();
  const pool = readTerminalSessionPool();
  const nextSessions = { ...pool.sessions, [clean.terminalAccountId]: clean };
  const nextActive = makeActive || !pool.activeAccountId ? clean.terminalAccountId : pool.activeAccountId;
  writeTerminalSessionPool({ activeAccountId: nextActive, sessions: nextSessions });
  return { activeAccountId: nextActive, sessions: nextSessions };
}

export function patchTerminalPoolSession(terminalAccountId, patch) {
  if (!terminalAccountId || !patch) return;
  const pool = readTerminalSessionPool();
  const existing = pool.sessions[terminalAccountId];
  if (!existing) return;
  const updated = { ...existing, ...patch };
  // Avoid redundant event loops when numbers haven't meaningfully changed
  if (
    updated.balance === existing.balance
    && updated.equity === existing.equity
    && updated.currency === existing.currency
    && updated.tradeMode === existing.tradeMode
  ) {
    return;
  }
  writeTerminalSessionPool({
    activeAccountId: pool.activeAccountId,
    sessions: { ...pool.sessions, [terminalAccountId]: updated },
  });
}

export function setActiveTerminalAccountId(terminalAccountId) {
  const pool = readTerminalSessionPool();
  if (!terminalAccountId || !pool.sessions[terminalAccountId]) return pool;
  if (pool.activeAccountId === terminalAccountId) return pool;
  writeTerminalSessionPool({ activeAccountId: terminalAccountId, sessions: pool.sessions });
  return { activeAccountId: terminalAccountId, sessions: pool.sessions };
}

export function removeTerminalPoolSession(terminalAccountId) {
  const pool = readTerminalSessionPool();
  if (!pool.sessions[terminalAccountId]) return pool;
  const nextSessions = { ...pool.sessions };
  delete nextSessions[terminalAccountId];
  const nextActive = pool.activeAccountId === terminalAccountId
    ? (Object.keys(nextSessions)[0] || '')
    : pool.activeAccountId;
  writeTerminalSessionPool({ activeAccountId: nextActive, sessions: nextSessions });
  return { activeAccountId: nextActive, sessions: nextSessions };
}

export function removeTerminalPoolSessionsByToken(expiredTokens) {
  const set = new Set((expiredTokens || []).filter(Boolean));
  if (set.size === 0) return readTerminalSessionPool();
  const pool = readTerminalSessionPool();
  const nextSessions = {};
  let changed = false;
  for (const [accId, entry] of Object.entries(pool.sessions)) {
    if (set.has(entry.token)) {
      changed = true;
    } else {
      nextSessions[accId] = entry;
    }
  }
  if (!changed) return pool;
  const nextActive = pool.activeAccountId && nextSessions[pool.activeAccountId]
    ? pool.activeAccountId
    : (Object.keys(nextSessions)[0] || '');
  writeTerminalSessionPool({ activeAccountId: nextActive, sessions: nextSessions });
  return { activeAccountId: nextActive, sessions: nextSessions };
}

// Convenience aliases for Copier consumers (now backed by the same unified pool!)
export function readCopierSessions() {
  return readTerminalSessionPool().sessions;
}

export function readCopyRoutes() {
  const id = uid();
  if (!id) return [];
  const rows = readJson(ls(), `${ROUTES_PREFIX}${id}`, []);
  return Array.isArray(rows) ? rows : [];
}

export function writeCopyRoutes(routes) {
  const id = uid();
  if (!id) return;
  writeJson(ls(), `${ROUTES_PREFIX}${id}`, Array.isArray(routes) ? routes : []);
  emitUpdate();
}

export function readCopyPaused() {
  const id = uid();
  if (!id) return false;
  return Boolean(readJson(ls(), `${PAUSED_PREFIX}${id}`, false));
}

export function writeCopyPaused(paused) {
  const id = uid();
  if (!id) return;
  writeJson(ls(), `${PAUSED_PREFIX}${id}`, Boolean(paused));
  emitUpdate();
}

/** Route ids disabled in the DB by Pause All; null when no server-side pause is recorded. */
export function readCopyPausedRouteIds() {
  const id = uid();
  if (!id) return null;
  const ids = readJson(ls(), `${PAUSED_IDS_PREFIX}${id}`, null);
  return Array.isArray(ids) ? ids.map(String) : null;
}

export function writeCopyPausedRouteIds(ids) {
  const id = uid();
  if (!id) return;
  writeJson(ls(), `${PAUSED_IDS_PREFIX}${id}`, Array.isArray(ids) ? ids.map(String) : null);
}

/** Fast Mode (default ON): fires Master + all Copiers simultaneously in parallel (<200ms). */
export function readCopyFastMode() {
  const id = uid();
  if (!id) return true;
  const val = readJson(ls(), `${FAST_MODE_PREFIX}${id}`, true);
  return val !== false;
}

export function writeCopyFastMode(fastMode) {
  const id = uid();
  if (!id) return;
  writeJson(ls(), `${FAST_MODE_PREFIX}${id}`, Boolean(fastMode));
  emitUpdate();
}

/** Map of masterTicket (string) -> array of linked copier legs. */
export function readCopyLinks() {
  const id = uid();
  if (!id) return {};
  const map = readJson(ls(), `${LINKS_PREFIX}${id}`, {});
  if (!map || typeof map !== 'object') return {};
  const cutoff = Date.now() - LINK_MAX_AGE_MS;
  const cleaned = {};
  for (const [mTicket, legs] of Object.entries(map)) {
    if (!Array.isArray(legs)) continue;
    const fresh = legs.filter((l) => !l.createdAt || l.createdAt >= cutoff);
    if (fresh.length > 0) cleaned[mTicket] = fresh;
  }
  return cleaned;
}

export function writeCopyLinks(linksMap) {
  const id = uid();
  if (!id) return;
  writeJson(ls(), `${LINKS_PREFIX}${id}`, linksMap && typeof linksMap === 'object' ? linksMap : {});
  emitUpdate();
}

export function readCopyActivity() {
  const id = uid();
  if (!id) return [];
  const rows = readJson(ls(), `${ACTIVITY_PREFIX}${id}`, []);
  return Array.isArray(rows) ? rows : [];
}

export function appendCopyActivity(entries) {
  const id = uid();
  if (!id) return [];
  const incoming = Array.isArray(entries) ? entries : [entries];
  const prev = readCopyActivity();
  const next = [...incoming, ...prev].slice(0, MAX_ACTIVITY_ITEMS);
  writeJson(ls(), `${ACTIVITY_PREFIX}${id}`, next);
  emitUpdate();
  return next;
}

export function clearCopyActivity() {
  const id = uid();
  if (!id) return;
  writeJson(ls(), `${ACTIVITY_PREFIX}${id}`, []);
  emitUpdate();
}
