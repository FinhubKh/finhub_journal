/**
 * Supabase persistence for Desk Copy Trader (`public.copy_routes` and `public.copy_links`).
 * Strict owner-only RLS; all functions gracefully tolerate offline/transient errors so
 * live order execution is never blocked.
 */
import { SUPABASE_URL, authFetch, authHeaders, getToken, getUserId } from './auth';

const ROUTE_COLS = 'id,user_id,master_account_id,copier_account_id,enabled,lot_mode,multiplier,fixed_lot,max_lot,copy_sl_tp,invert_side,max_slippage_pips,skip_below_min,created_at,updated_at';
const LINK_COLS = 'id,user_id,route_id,master_account_id,copier_account_id,master_ticket,copier_ticket,symbol,side,order_type,master_volume,copier_volume,status,created_at';

function isUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
}

export function dbRowToRoute(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    masterAccountId: String(row.master_account_id),
    copierAccountId: String(row.copier_account_id),
    enabled: row.enabled !== false,
    lotMode: row.lot_mode || 'multiplier',
    multiplier: Number(row.multiplier) || 1,
    fixedLot: Number(row.fixed_lot) || 0.01,
    maxLot: Number(row.max_lot) || 0,
    copySlTp: row.copy_sl_tp !== false,
    invertSide: Boolean(row.invert_side),
    maxSlippagePips: Number(row.max_slippage_pips) || 0,
    skipBelowMin: Boolean(row.skip_below_min),
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now(),
  };
}

export function routeToDbPayload(route, userId) {
  return {
    ...(isUuid(route.id) ? { id: route.id } : {}),
    user_id: userId,
    master_account_id: route.masterAccountId,
    copier_account_id: route.copierAccountId,
    enabled: route.enabled !== false,
    lot_mode: route.lotMode || 'multiplier',
    multiplier: Math.max(0.01, Number(route.multiplier) || 1),
    fixed_lot: Math.max(0.01, Number(route.fixedLot) || 0.01),
    max_lot: Math.max(0.01, Number(route.maxLot) || 5),
    copy_sl_tp: route.copySlTp !== false,
    invert_side: Boolean(route.invertSide),
    max_slippage_pips: Math.max(0, Number(route.maxSlippagePips) || 0),
    skip_below_min: Boolean(route.skipBelowMin),
    updated_at: new Date().toISOString(),
  };
}

export async function listCopyRoutesFromDb() {
  const uid = getUserId();
  if (!uid) return null;
  const p = new URLSearchParams({
    select: ROUTE_COLS,
    user_id: `eq.${uid}`,
    order: 'created_at.desc',
  });
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/copy_routes?${p.toString()}`, {
    headers: authHeaders(getToken()),
  });
  if (!res.ok) return null;
  const rows = await res.json().catch(() => null);
  return Array.isArray(rows) ? rows.map(dbRowToRoute).filter(Boolean) : null;
}

export async function upsertCopyRouteInDb(route) {
  const uid = getUserId();
  if (!uid) return null;
  const payload = routeToDbPayload(route, uid);
  const res = await authFetch(
    `${SUPABASE_URL}/rest/v1/copy_routes?on_conflict=user_id,master_account_id,copier_account_id`,
    {
      method: 'POST',
      headers: {
        ...authHeaders(getToken()),
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) return null;
  const rows = await res.json().catch(() => null);
  const row = Array.isArray(rows) ? rows[0] : rows;
  return dbRowToRoute(row);
}

/** Strict bulk toggle for Pause All: throws on failure and returns the ids actually updated. */
export async function setCopyRoutesEnabledInDb(routeIds, enabled) {
  const uid = getUserId();
  if (!uid) throw new Error('Sign in required');
  const ids = (routeIds || []).filter(isUuid);
  if (ids.length === 0) return [];
  const p = new URLSearchParams({
    select: 'id',
    user_id: `eq.${uid}`,
    id: `in.(${ids.join(',')})`,
  });
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/copy_routes?${p.toString()}`, {
    method: 'PATCH',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify({ enabled: Boolean(enabled), updated_at: new Date().toISOString() }),
  });
  const rows = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(rows)) throw new Error(rows?.message || `Could not update copy routes (${res.status})`);
  return rows.map((r) => String(r.id));
}

export async function deleteCopyRouteInDb(routeId) {
  const uid = getUserId();
  if (!uid || !isUuid(routeId)) return;
  await authFetch(
    `${SUPABASE_URL}/rest/v1/copy_routes?id=eq.${encodeURIComponent(routeId)}&user_id=eq.${encodeURIComponent(uid)}`,
    {
      method: 'DELETE',
      headers: authHeaders(getToken()),
    },
  ).catch(() => null);
}

export async function listOpenCopyLinksFromDb(accountsById = null) {
  const uid = getUserId();
  if (!uid) return null;
  const p = new URLSearchParams({
    select: LINK_COLS,
    user_id: `eq.${uid}`,
    status: 'eq.open',
    order: 'created_at.desc',
    limit: '100',
  });
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/copy_links?${p.toString()}`, {
    headers: authHeaders(getToken()),
  });
  if (!res.ok) return null;
  const rows = await res.json().catch(() => null);
  if (!Array.isArray(rows)) return null;

  const map = {};
  for (const r of rows) {
    const key = String(r.master_ticket);
    if (!map[key]) map[key] = [];
    const accLabel = accountsById?.get?.(String(r.copier_account_id))?.label || `Account ${String(r.copier_account_id).slice(0, 6)}`;
    map[key].push({
      dbId: String(r.id),
      routeId: r.route_id ? String(r.route_id) : null,
      masterAccountId: String(r.master_account_id),
      copierAccountId: String(r.copier_account_id),
      copierAccountName: accLabel,
      copierTicket: Number(r.copier_ticket),
      copierVolume: Number(r.copier_volume) || 0,
      masterVolume: Number(r.master_volume) || 0,
      symbol: r.symbol,
      side: r.side,
      orderType: r.order_type || 'market',
      createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
    });
  }
  return map;
}

export async function insertCopyLinksInDb(masterTicket, legs) {
  const uid = getUserId();
  if (!uid || !masterTicket || !Array.isArray(legs) || legs.length === 0) return [];
  const payload = legs
    .filter((l) => isUuid(l.masterAccountId) && isUuid(l.copierAccountId) && Number(l.copierTicket) > 0)
    .map((l) => ({
      user_id: uid,
      route_id: isUuid(l.routeId) ? l.routeId : null,
      master_account_id: l.masterAccountId,
      copier_account_id: l.copierAccountId,
      master_ticket: Number(masterTicket),
      copier_ticket: Number(l.copierTicket),
      symbol: String(l.symbol || 'UNKNOWN'),
      side: l.side === 'sell' ? 'sell' : 'buy',
      order_type: String(l.orderType || 'market'),
      master_volume: Math.max(0.0001, Number(l.masterVolume) || 0.01),
      copier_volume: Math.max(0.0001, Number(l.copierVolume) || 0.01),
      status: 'open',
    }));
  if (payload.length === 0) return [];
  const res = await authFetch(`${SUPABASE_URL}/rest/v1/copy_links`, {
    method: 'POST',
    headers: { ...authHeaders(getToken()), Prefer: 'return=representation' },
    body: JSON.stringify(payload),
  }).catch(() => null);
  if (!res?.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

export async function markCopyLinksStatusInDb(masterTicket, copierTickets, status = 'closed') {
  const uid = getUserId();
  if (!uid || !masterTicket || !copierTickets?.length) return;
  const nowIso = new Date().toISOString();
  await Promise.allSettled(
    copierTickets.map((ct) => authFetch(
      `${SUPABASE_URL}/rest/v1/copy_links?user_id=eq.${encodeURIComponent(uid)}&master_ticket=eq.${encodeURIComponent(masterTicket)}&copier_ticket=eq.${encodeURIComponent(ct)}&status=eq.open`,
      {
        method: 'PATCH',
        headers: { ...authHeaders(getToken()), Prefer: 'return=minimal' },
        body: JSON.stringify({ status, closed_at: nowIso }),
      },
    )),
  );
}

export async function updateCopyLinkVolumesInDb(masterTicket, copierTicket, { masterVolume, copierVolume }) {
  const uid = getUserId();
  if (!uid || !masterTicket || !copierTicket) return;
  await authFetch(
    `${SUPABASE_URL}/rest/v1/copy_links?user_id=eq.${encodeURIComponent(uid)}&master_ticket=eq.${encodeURIComponent(masterTicket)}&copier_ticket=eq.${encodeURIComponent(copierTicket)}&status=eq.open`,
    {
      method: 'PATCH',
      headers: { ...authHeaders(getToken()), Prefer: 'return=minimal' },
      body: JSON.stringify({
        master_volume: Math.max(0.0001, Number(masterVolume) || 0.01),
        copier_volume: Math.max(0.0001, Number(copierVolume) || 0.01),
      }),
    },
  ).catch(() => null);
}
