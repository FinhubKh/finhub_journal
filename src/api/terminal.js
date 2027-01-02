/**
 * Finhub Desk Live MT5 Trading Terminal client (bridge.finhubkh.com/terminal/*)
 * + standalone Terminal Account CRUD (public.terminal_accounts — separate from Journal accounts).
 *
 * Master trading passwords are sent ONLY to POST /terminal/session/unlock over TLS and NEVER stored.
 * Only the short-lived random session_token handle is kept in per-tab sessionStorage to survive refresh/navigation.
 */
import { cleanExecution, cleanTerminalResponse, terminalErrorKind, terminalErrorMessage } from '../lib/terminalErrors';
import { SUPABASE_URL, authFetch, authHeaders, ensureFreshSession, getToken, getUserId } from './auth';

const DEFAULT_TERMINAL_BASE = 'https://bridge.finhubkh.com/terminal';
const TERMINAL_ACCOUNT_COLS = 'id,user_id,label,broker,server,login,account_type,is_default,has_saved_credentials,last_connected_at,created_at';

export function resolveTerminalHttpBase() {
  const custom = (import.meta.env?.VITE_TERMINAL_API_URL || '').trim();
  if (custom) return custom.replace(/\/$/, '');
  return DEFAULT_TERMINAL_BASE;
}

export function resolveTerminalWsUrl(sessionToken, symbol) {
  const httpBase = resolveTerminalHttpBase();
  const wsBase = httpBase.replace(/^http/i, 'ws');
  const params = new URLSearchParams({ token: sessionToken });
  if (symbol) params.set('symbol', symbol);
  return `${wsBase}/ws?${params.toString()}`;
}

async function terminalRequest(path, { method = 'GET', body, sessionToken } = {}) {
  await ensureFreshSession().catch(() => null);
  const jwt = getToken();
  const headers = {
    Authorization: `Bearer ${jwt}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (sessionToken) headers['X-Terminal-Session'] = sessionToken;

  const kind = terminalErrorKind(path);
  const res = await fetch(`${resolveTerminalHttpBase()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch((cause) => {
    const err = new Error(terminalErrorMessage('', { status: 503, kind }));
    err.cause = cause;
    throw err;
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(terminalErrorMessage(data?.error, { status: res.status, kind }));
    err.status = res.status;
    err.code = data?.code || null;
    err.data = cleanTerminalResponse(data, path);
    throw err;
  }
  return cleanTerminalResponse(data, path);
}

export function getTerminalHealth() {
  return fetch(`${resolveTerminalHttpBase()}/health`)
    .then((r) => r.json())
    .catch(() => ({ ok: false }));
}

// ── Standalone MT5 Terminal Accounts (separate from Journal trading_accounts) ──

export async function listTerminalAccounts() {
  const uid = getUserId();
  if (!uid) return [];
  const p = new URLSearchParams({
    select: TERMINAL_ACCOUNT_COLS,
    user_id: `eq.${uid}`,
    order: 'is_default.desc,last_connected_at.desc.nullslast,created_at.asc',
  });
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/terminal_accounts?${p.toString()}`, {
    headers: authHeaders(getToken()),
  });
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows.map(cleanExecution) : [];
}

export async function createTerminalAccount({ label, broker = '', server, login, accountType = 'live' }) {
  const uid = getUserId();
  if (!uid) throw new Error('Sign in required');
  const cleanLabel = String(label || '').trim();
  const cleanServer = String(server || '').trim();
  const cleanLogin = String(login || '').trim();
  if (!cleanLabel) throw new Error('Account label is required.');
  if (!/^\d+$/.test(cleanLogin)) throw new Error('Enter a numeric MT5 login ID.');
  if (!cleanServer) throw new Error('Broker server name is required.');

  const res = await authFetch(`${SUPABASE_URL}/rest/v1/terminal_accounts`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify({
      user_id: uid,
      label: cleanLabel,
      broker: String(broker || '').trim(),
      server: cleanServer,
      login: cleanLogin,
      account_type: ['live', 'demo', 'prop'].includes(accountType) ? accountType : 'live',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 409 || data?.code === '23505') {
      throw new Error(`MT5 login ${cleanLogin} on ${cleanServer} is already in your Trade Accounts list.`);
    }
    throw new Error('Could not save this MT5 account. Please try again.');
  }
  return Array.isArray(data) ? data[0] : data;
}

export async function deleteTerminalAccount(id) {
  const uid = getUserId();
  if (!uid || !id) return;
  const res = await authFetch(
    `${SUPABASE_URL}/rest/v1/terminal_accounts?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(uid)}`,
    { method: 'DELETE', headers: authHeaders(getToken()) },
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error('Could not remove this MT5 account. Please try again.');
  }
}

// ── Live Session & Order Execution ──

export function unlockTerminalSession({
  terminalAccountId,
  masterPassword,
  login,
  server,
  acceptedDisclaimer,
  rememberCredentials = false,
  useSavedCredentials = false,
}) {
  return terminalRequest('/session/unlock', {
    method: 'POST',
    body: {
      terminal_account_id: terminalAccountId,
      ...(masterPassword ? { master_password: masterPassword } : {}),
      login: login || undefined,
      server: server || undefined,
      accepted_disclaimer: Boolean(acceptedDisclaimer),
      ...(rememberCredentials ? { remember_credentials: true } : {}),
      ...(useSavedCredentials ? { use_saved_credentials: true } : {}),
    },
  });
}

export function keepaliveTerminalSessions(sessionTokens) {
  const tokens = Array.isArray(sessionTokens) ? sessionTokens.filter(Boolean) : [];
  if (!tokens.length) return Promise.resolve({ ok: true, alive: [], expired: [] });
  return terminalRequest('/session/keepalive', {
    method: 'POST',
    body: { session_tokens: tokens },
  });
}

export function forgetTerminalCredentials(terminalAccountId) {
  if (!terminalAccountId) return Promise.resolve({ ok: true });
  return terminalRequest(`/credentials/${encodeURIComponent(terminalAccountId)}`, {
    method: 'DELETE',
  });
}

export function placeTerminalCopyOrders({ masterSessionToken, masterOrder, copiers = [] }) {
  return terminalRequest('/copy/orders', {
    method: 'POST',
    body: {
      master_session_token: masterSessionToken,
      master_order: masterOrder,
      copiers,
    },
  });
}

export function getCopyMirrorStatus() {
  return terminalRequest('/copy/status', { method: 'GET' });
}

export function syncCopyMirror({ pausedRouteIds } = {}) {
  return terminalRequest('/copy/sync', {
    method: 'POST',
    body: pausedRouteIds?.length ? { paused_route_ids: pausedRouteIds } : {},
  });
}

export function lockTerminalSession(sessionToken) {
  if (!sessionToken) return Promise.resolve({ ok: true });
  return terminalRequest('/session/lock', { method: 'POST', sessionToken }).catch(() => ({ ok: true }));
}

export function getTerminalSymbolSpec(sessionToken, symbol) {
  return terminalRequest(`/symbol-spec?symbol=${encodeURIComponent(symbol)}`, { sessionToken });
}

export function placeTerminalOrder(sessionToken, order) {
  return terminalRequest('/orders', {
    method: 'POST',
    sessionToken,
    body: order,
  });
}

export function modifyTerminalPosition(sessionToken, ticket, { sl, tp, deskManagedCopiers } = {}) {
  return terminalRequest(`/positions/${encodeURIComponent(ticket)}`, {
    method: 'PATCH',
    sessionToken,
    body: {
      sl: sl ?? null,
      tp: tp ?? null,
      ...(Array.isArray(deskManagedCopiers) ? { desk_managed_copiers: deskManagedCopiers } : {}),
    },
  });
}

export function closeTerminalPosition(sessionToken, ticket, { volume, clientOrderId, deskManagedCopiers } = {}) {
  return terminalRequest(`/positions/${encodeURIComponent(ticket)}/close`, {
    method: 'POST',
    sessionToken,
    body: {
      ...(volume != null ? { volume } : {}),
      ...(clientOrderId ? { client_order_id: clientOrderId } : {}),
      ...(Array.isArray(deskManagedCopiers) ? { desk_managed_copiers: deskManagedCopiers } : {}),
    },
  });
}

export function cancelTerminalOrder(sessionToken, ticket, { deskManagedCopiers } = {}) {
  let qs = '';
  if (Array.isArray(deskManagedCopiers)) {
    const val = deskManagedCopiers.length > 0 ? deskManagedCopiers.join(',') : 'none';
    qs = `?desk_managed_copiers=${encodeURIComponent(val)}`;
  }
  return terminalRequest(`/orders/${encodeURIComponent(ticket)}${qs}`, {
    method: 'DELETE',
    sessionToken,
  });
}

export async function listTradeExecutions(terminalAccountId, limit = 30) {
  if (!terminalAccountId) return [];
  const p = new URLSearchParams({
    select: 'id,action,symbol,broker_symbol,side,order_type,volume,requested_price,filled_price,sl,tp,mt5_ticket,mt5_retcode,status,error,setup_tag,created_at',
    terminal_account_id: `eq.${terminalAccountId}`,
    order: 'created_at.desc',
    limit: String(limit),
  });
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/trade_executions?${p.toString()}`, {
    headers: authHeaders(getToken()),
  });
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows.map(cleanExecution) : [];
}
