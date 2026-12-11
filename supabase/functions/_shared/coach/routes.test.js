import { describe, expect, it, vi } from 'vitest';
import { handleCoachRequest } from './routes.js';

const BASE = 'https://x.supabase.co/functions/v1/coach';
const USER = { id: 'u1' };

function req(path, { method = 'POST', body, headers = {} } = {}) {
  return new Request(`${BASE}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function deps(over = {}) {
  const db = {
    claimNext: vi.fn(async () => [{ id: 'd1', user_id: 'u1', account_id: 'a1', kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10', attempts: 1 }]),
    claimOne: vi.fn(async () => null),
    getDebrief: vi.fn(async () => null),
    saveDebrief: vi.fn(async () => {}),
    getAccount: vi.fn(async (id) => (id === 'a1' ? { id: 'a1', user_id: 'u1' } : { id, user_id: 'someone-else' })),
    getSettings: vi.fn(async () => ({ language: 'en', timezone: 'Asia/Phnom_Penh' })),
    listThread: vi.fn(async () => [{ role: 'user', content: 'hi' }]),
    ...over.db,
  };
  return {
    enabled: true,
    syncSecret: 's3cret',
    getUser: vi.fn(async (r) => (r.headers.get('Authorization') === 'Bearer good' ? USER : null)),
    makeGenerateDeps: vi.fn(() => ({
      loadTrades: async () => [],
      loadPreviousFocus: async () => null,
      searchNotes: async () => [],
      llm: async () => ({ status: 500 }),
      language: 'en',
      model: 'm',
    })),
    makeChatDeps: vi.fn(() => ({})),
    answerChat: vi.fn(async () => ({ status: 200, body: { reply: 'yo' } })),
    ...over,
    db,
  };
}

const AUTH = { Authorization: 'Bearer good' };

describe('handleCoachRequest', () => {
  it('returns 503 when the coach is switched off', async () => {
    expect(await handleCoachRequest(req('run'), deps({ enabled: false }))).toEqual({ status: 503, body: { error: 'coach_disabled' } });
  });

  it('run: refuses a wrong secret', async () => {
    const d = deps();
    const r = await handleCoachRequest(req('run', { headers: { 'x-sync-secret': 'nope' } }), d);
    expect(r.status).toBe(401);
    expect(d.db.claimNext).not.toHaveBeenCalled();
  });

  it('run: claims one row, writes it and saves the update', async () => {
    const d = deps();
    const r = await handleCoachRequest(req('run', { headers: { 'x-sync-secret': 's3cret' } }), d);
    expect(r.status).toBe(200);
    expect(d.db.claimNext).toHaveBeenCalledWith(1);
    expect(d.db.saveDebrief).toHaveBeenCalledTimes(1);
    expect(d.db.saveDebrief.mock.calls[0][0]).toBe('d1');
    expect(r.body.results).toEqual([{ id: 'd1', status: 'failed' }]); // no trades → failed
  });

  it('generate: needs a signed-in user', async () => {
    expect((await handleCoachRequest(req('generate', { body: { debriefId: 'd1' } }), deps())).status).toBe(401);
  });

  it("generate: 404 for someone else's debrief", async () => {
    const d = deps({ db: { getDebrief: vi.fn(async () => ({ id: 'd1', user_id: 'other' })) } });
    const r = await handleCoachRequest(req('generate', { body: { debriefId: 'd1' }, headers: AUTH }), d);
    expect(r.status).toBe(404);
  });

  it('generate: returns the row as is when it cannot be claimed (already ready or running)', async () => {
    const row = { id: 'd1', user_id: 'u1', status: 'ready' };
    const d = deps({ db: { getDebrief: vi.fn(async () => row) } });
    const r = await handleCoachRequest(req('generate', { body: { debriefId: 'd1' }, headers: AUTH }), d);
    expect(r).toEqual({ status: 200, body: { debrief: row } });
  });

  it('generate: writes a claimed row and returns the merged result', async () => {
    const claimed = { id: 'd1', user_id: 'u1', account_id: 'a1', kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10', attempts: 1 };
    const d = deps({ db: { claimOne: vi.fn(async () => claimed) } });
    const r = await handleCoachRequest(req('generate', { body: { debriefId: 'd1' }, headers: AUTH }), d);
    expect(d.db.claimOne).toHaveBeenCalledWith('d1', 'u1');
    expect(r.status).toBe(200);
    expect(r.body.debrief.id).toBe('d1');
    expect(r.body.debrief.status).toBe('failed');
  });

  it("chat: 404 for someone else's account", async () => {
    const r = await handleCoachRequest(req('chat', { body: { accountId: 'a2', message: 'hi' }, headers: AUTH }), deps());
    expect(r.status).toBe(404);
  });

  it('chat: 404 for a debrief thread on another account', async () => {
    const d = deps({ db: { getDebrief: vi.fn(async () => ({ id: 'd9', user_id: 'u1', account_id: 'a3' })) } });
    const r = await handleCoachRequest(req('chat', { body: { accountId: 'a1', debriefId: 'd9', message: 'hi' }, headers: AUTH }), d);
    expect(r.status).toBe(404);
  });

  it('chat POST: answers through answerChat with the thread debrief', async () => {
    const debrief = { id: 'd1', user_id: 'u1', account_id: 'a1' };
    const d = deps({ db: { getDebrief: vi.fn(async () => debrief) } });
    const r = await handleCoachRequest(req('chat', { body: { accountId: 'a1', debriefId: 'd1', message: 'why?' }, headers: AUTH }), d);
    expect(r).toEqual({ status: 200, body: { reply: 'yo' } });
    expect(d.answerChat.mock.calls[0][0]).toEqual({ message: 'why?', language: 'en', threadDebrief: debrief });
  });

  it('chat GET: lists the thread', async () => {
    const d = deps();
    const r = await handleCoachRequest(new Request(`${BASE}/chat?accountId=a1`, { headers: AUTH }), d);
    expect(r).toEqual({ status: 200, body: { messages: [{ role: 'user', content: 'hi' }] } });
    expect(d.db.listThread).toHaveBeenCalledWith('u1', 'a1', null, 50);
  });

  it('unknown route: 404', async () => {
    expect((await handleCoachRequest(req('nope', { headers: AUTH }), deps())).status).toBe(404);
  });
});
