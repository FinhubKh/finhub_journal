/**
 * Global copy pause without a schema change: enabled `copy_routes` are disabled in the DB so the
 * server daemon stops opening trades. The ids to restore are remembered locally, and local routes
 * keep showing their intended `enabled` state while paused.
 */

export function applyPausedOverlay(routes, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return routes;
  const set = new Set(ids.map(String));
  return (routes || []).map((r) => (set.has(String(r.id)) ? { ...r, enabled: true } : r));
}

const uniq = (list) => [...new Set(list.map(String))];

export function createPauseController({ listRoutes, setEnabled, sync, store }) {
  async function load() {
    const rows = await listRoutes();
    if (!Array.isArray(rows)) throw new Error('Could not reach your saved copy routes.');
    return rows;
  }

  function publish(dbRows, ids) {
    const dbIds = new Set(dbRows.map((r) => String(r.id)));
    const localOnly = store.readRoutes().filter((r) => !dbIds.has(String(r.id)));
    store.writeRoutes(applyPausedOverlay([...dbRows, ...localOnly], ids));
  }

  async function pause() {
    let disabled = false;
    try {
      const before = await load();
      const remembered = store.readIds() || [];
      const dbIds = new Set(before.map((r) => String(r.id)));
      const localOnly = store.readRoutes().filter((r) => r.enabled && !dbIds.has(String(r.id))).map((r) => r.id);
      const targets = before.filter((r) => r.enabled).map((r) => r.id);
      // Remember first so an interrupted request can still be undone.
      store.writeIds(uniq([...remembered, ...targets, ...localOnly]));
      const changed = targets.length ? await setEnabled(targets, false) : [];
      const ids = uniq([...remembered, ...changed, ...localOnly]);
      store.writeIds(ids.length ? ids : null);
      const after = await load();
      if (after.some((r) => r.enabled)) throw new Error('Some copy routes are still enabled.');
      disabled = true;
      publish(after, ids);
      const res = await sync({ pausedRouteIds: ids.filter((id) => dbIds.has(id)) });
      if (!res?.ok) throw new Error('Copy server did not confirm the pause.');
      store.writeIds(ids);
      store.writePaused(true);
      return { ok: true, legacyServer: res.synced === true && res.paused === undefined };
    } catch (err) {
      return { ok: false, error: err?.message || 'Request failed', routesDisabled: disabled };
    }
  }

  async function resume() {
    try {
      const ids = store.readIds() || [];
      const before = await load();
      const targets = before.filter((r) => ids.includes(String(r.id)) && !r.enabled).map((r) => r.id);
      if (targets.length) {
        const changed = await setEnabled(targets, true);
        if (changed.length < targets.length) throw new Error('Some copy routes could not be re-enabled.');
      }
      const after = targets.length ? await load() : before;
      publish(after, ids);
      store.writeIds(null);
      store.writePaused(false);
      await sync({}).catch(() => null);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Request failed' };
    }
  }

  /** Align local pause state with freshly loaded DB routes. */
  async function reconcile(dbRows) {
    const ids = store.readIds();
    if (!store.readPaused()) {
      publish(dbRows, ids);
      return { ok: true };
    }
    if (ids === null) {
      // Pause saved by an older client that only flagged this browser.
      store.writePaused(false);
      return pause();
    }
    if (dbRows.some((r) => r.enabled)) {
      store.writeIds(null);
      store.writePaused(false);
      publish(dbRows, null);
      return { ok: true };
    }
    publish(dbRows, ids);
    return { ok: true };
  }

  return { pause, resume, reconcile };
}
