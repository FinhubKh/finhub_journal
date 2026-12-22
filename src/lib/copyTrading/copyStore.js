/**
 * User-scoped persistence for Desk Multi-Account Copy Trader.
 * - Routes, ticket links, global pause flag, and recent copy ledger persist in localStorage per userId.
 * - Ephemeral MT5 copier session handles (NEVER passwords!) live strictly in per-tab sessionStorage.
 * - Emits a lightweight window event so CopyTraderPage and ChartPage stay instantly synchronized.
 */
import { getUserId } from '../../api/auth';

const ROUTES_PREFIX = 'finhub:v2:copy_routes_v1:';
const LINKS_PREFIX = 'finhub:v2:copy_links_v1:';
const ACTIVITY_PREFIX = 'finhub:v2:copy_activity_v1:';
const PAUSED_PREFIX = 'finhub:v2:copy_paused_v1:';
const COPIER_SESSIONS_KEY = 'finhub:mt5_copier_sessions_v1';
export const COPY_STORE_EVENT = 'finhub:copy-store-updated';

const MAX_ACTIVITY_ITEMS = 60;
const LINK_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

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

/**
 * Ephemeral per-tab RAM session handles for unlocked Copier accounts.
 * NEVER stores any password — strictly the random session_token + account summary snapshot.
 */
export function readCopierSessions() {
  const id = uid();
  if (!id) return {};
  const parsed = readJson(ss(), COPIER_SESSIONS_KEY, null);
  if (!parsed || parsed.userId !== id || typeof parsed.sessions !== 'object') return {};
  return parsed.sessions || {};
}

export function writeCopierSessions(sessionsMap) {
  const id = uid();
  if (!id) return;
  const storage = ss();
  if (!storage) return;
  const clean = sessionsMap && typeof sessionsMap === 'object' ? sessionsMap : {};
  if (Object.keys(clean).length === 0) {
    try {
      storage.removeItem(COPIER_SESSIONS_KEY);
    } catch {
      /* ignore */
    }
  } else {
    writeJson(storage, COPIER_SESSIONS_KEY, { userId: id, sessions: clean });
  }
  emitUpdate();
}
