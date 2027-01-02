import { describe, expect, it, vi } from 'vitest';
import { applyPausedOverlay, createPauseController } from './copyPause.js';

function setup({ routes = [{ id: 'a', enabled: true }, { id: 'b', enabled: false }, { id: 'c', enabled: true }] } = {}) {
  const db = routes.map((r) => ({ ...r }));
  const mem = { paused: false, ids: null, local: routes.map((r) => ({ ...r })) };
  const deps = {
    listRoutes: vi.fn(async () => db.map((r) => ({ ...r }))),
    setEnabled: vi.fn(async (ids, enabled) => {
      const hit = db.filter((r) => (ids ? ids.includes(r.id) : r.enabled));
      hit.forEach((r) => { r.enabled = enabled; });
      return hit.map((r) => r.id);
    }),
    sync: vi.fn(async () => ({ ok: true, synced: true, paused: 1 })),
    store: {
      readPaused: () => mem.paused,
      writePaused: (v) => { mem.paused = v; },
      readIds: () => mem.ids,
      writeIds: (v) => { mem.ids = v; },
      readRoutes: () => mem.local,
      writeRoutes: (v) => { mem.local = v; },
    },
  };
  return { db, mem, deps, ctl: createPauseController(deps) };
}

describe('copy pause controller', () => {
  it('disables enabled routes in the DB, tells the daemon, and restores only those', async () => {
    const { db, mem, deps, ctl } = setup();
    await expect(ctl.pause()).resolves.toMatchObject({ ok: true });
    expect(db.every((r) => !r.enabled)).toBe(true);
    expect(deps.sync).toHaveBeenCalledWith({ pausedRouteIds: ['a', 'c'] });
    expect(mem).toMatchObject({ paused: true, ids: ['a', 'c'] });
    expect(mem.local.map((r) => r.enabled)).toEqual([true, false, true]);
    await expect(ctl.resume()).resolves.toMatchObject({ ok: true });
    expect(db.map((r) => r.enabled)).toEqual([true, false, true]);
    expect(mem).toMatchObject({ paused: false, ids: null });
  });

  it('reports failure and stays unpaused when the DB write fails', async () => {
    const { mem, deps, ctl } = setup();
    deps.setEnabled.mockRejectedValueOnce(new Error('nope'));
    await expect(ctl.pause()).resolves.toMatchObject({ ok: false });
    expect(mem.paused).toBe(false);
  });

  it('fails when routes remain enabled', async () => {
    const { mem, deps, ctl } = setup();
    deps.setEnabled.mockResolvedValueOnce([]);
    await expect(ctl.pause()).resolves.toMatchObject({ ok: false });
    expect(mem.paused).toBe(false);
  });

  it('reports an unconfirmed daemon and keeps ids for a retry', async () => {
    const { mem, deps, ctl } = setup();
    deps.sync.mockRejectedValueOnce(new Error('down'));
    await expect(ctl.pause()).resolves.toMatchObject({ ok: false });
    expect(mem.paused).toBe(false);
    await expect(ctl.pause()).resolves.toMatchObject({ ok: true });
    expect(mem.ids).toEqual(['a', 'c']);
  });

  it('stays paused when resume fails', async () => {
    const { mem, deps, ctl } = setup();
    await ctl.pause();
    deps.setEnabled.mockRejectedValueOnce(new Error('nope'));
    await expect(ctl.resume()).resolves.toMatchObject({ ok: false });
    expect(mem.paused).toBe(true);
  });

  it('enforces a legacy local-only pause', async () => {
    const { db, mem, ctl } = setup();
    mem.paused = true;
    await expect(ctl.reconcile(db.map((r) => ({ ...r })))).resolves.toMatchObject({ ok: true });
    expect(db.every((r) => !r.enabled)).toBe(true);
    expect(mem.ids).toEqual(['a', 'c']);
  });

  it('clears the pause when routes were re-enabled elsewhere', async () => {
    const { db, mem, ctl } = setup();
    await ctl.pause();
    db[0].enabled = true;
    await ctl.reconcile(db.map((r) => ({ ...r })));
    expect(mem.paused).toBe(false);
  });

  it('overlays remembered ids', () => {
    expect(applyPausedOverlay([{ id: 'a', enabled: false }], ['a'])[0].enabled).toBe(true);
  });
});
