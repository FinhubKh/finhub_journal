import { describe, expect, it, vi } from 'vitest';
import { handleCoachRequest } from './routes.js';

const BASE = 'https://x.supabase.co/functions/v1/coach';
const id = (hex) => `00000000-0000-4000-8000-${hex.padStart(12, '0')}`;
const U1 = id('1');
const A1 = id('a1');
const A2 = id('a2');
const A3 = id('a3');
const D1 = id('d1');
const D9 = id('d9');
const USER = { id: U1 };

function req(path, { method = 'POST', body, headers = {} } = {}) {
  return new Request(`${BASE}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const CLAIMED = { id: D1, user_id: U1, account_id: A1, kind: 'daily', period_start: '2026-12-10', period_end: '2026-12-10', attempts: 1 };

function deps(over = {}) {
  const db = {
    claimNext: vi.fn(async () => [CLAIMED]),
    claimOne: vi.fn(async () => null),
    getDebrief: vi.fn(async () => null),
    saveDebrief: vi.fn(async () => true), // true = the row was updated, false = the lease was lost
    getAccount: vi.fn(async (accountId) => (accountId === A1 ? { id: A1, user_id: U1 } : { id: accountId, user_id: 'someone-else' })),
    getSettings: vi.fn(async () => ({ enabled: true, language: 'en', timezone: 'Asia/Phnom_Penh' })),
    listThread: vi.fn(async () => [{ role: 'user', content: 'hi' }]),
    spendAnalysis: vi.fn(async () => ({ outcome: 'ok', debrief: CLAIMED, credit_use_id: 'use-1', left: 2 })),
    refundCredit: vi.fn(async () => true),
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
const RUN = { 'x-sync-secret': 's3cret' };
const badRequest = { status: 400, body: { error: 'bad_request' } };
const coachOff = { status: 403, body: { error: 'coach_off' } };

describe('handleCoachRequest', () => {
  describe('kill switch', () => {
    it('returns 503 on every route when the coach is switched off', async () => {
      const off = { status: 503, body: { error: 'coach_disabled' } };
      expect(await handleCoachRequest(req('run', { headers: RUN }), deps({ enabled: false }))).toEqual(off);
      expect(await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), deps({ enabled: false }))).toEqual(off);
      expect(await handleCoachRequest(req('chat', { body: { accountId: A1, message: 'hi' }, headers: AUTH }), deps({ enabled: false }))).toEqual(off);
      expect(await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}`, { headers: AUTH }), deps({ enabled: false }))).toEqual(off);
      expect(await handleCoachRequest(req('analyze', { body: { accountId: A1, day: '2026-12-10' }, headers: AUTH }), deps({ enabled: false }))).toEqual(off);
    });

    it('does not look anything up when it is off', async () => {
      const d = deps({ enabled: false });
      await handleCoachRequest(req('chat', { body: { accountId: A1, message: 'hi' }, headers: AUTH }), d);
      await handleCoachRequest(req('analyze', { body: { accountId: A1, day: '2026-12-10' }, headers: AUTH }), d);
      expect(d.getUser).not.toHaveBeenCalled();
      expect(d.db.getAccount).not.toHaveBeenCalled();
      expect(d.answerChat).not.toHaveBeenCalled();
      expect(d.db.spendAnalysis).not.toHaveBeenCalled();
    });
  });

  describe('run', () => {
    it('refuses a wrong secret', async () => {
      const d = deps();
      const r = await handleCoachRequest(req('run', { headers: { 'x-sync-secret': 'nope' } }), d);
      expect(r.status).toBe(401);
      expect(d.db.claimNext).not.toHaveBeenCalled();
    });

    it('refuses everything when the server has no secret, even an empty header', async () => {
      for (const syncSecret of ['', undefined]) {
        const d = deps({ syncSecret });
        expect((await handleCoachRequest(req('run', { headers: { 'x-sync-secret': '' } }), d)).status).toBe(401);
        expect((await handleCoachRequest(req('run'), d)).status).toBe(401);
        expect(d.db.claimNext).not.toHaveBeenCalled();
      }
    });

    it('claims one row, writes it and saves the update against that row', async () => {
      const d = deps();
      const r = await handleCoachRequest(req('run', { headers: RUN }), d);
      expect(r.status).toBe(200);
      expect(d.db.claimNext).toHaveBeenCalledWith(1);
      expect(d.db.saveDebrief).toHaveBeenCalledTimes(1);
      const [savedRow, update] = d.db.saveDebrief.mock.calls[0];
      expect(savedRow).toBe(CLAIMED);
      expect(update.status).toBe('failed');
      expect(r.body.results).toEqual([{ id: D1, status: 'failed' }]); // no trades → failed
    });

    it('does not report a result the database refused (lost lease) as saved', async () => {
      const d = deps({ db: { saveDebrief: vi.fn(async () => false) } });
      const r = await handleCoachRequest(req('run', { headers: RUN }), d);
      expect(r.status).toBe(200);
      expect(d.db.saveDebrief).toHaveBeenCalledTimes(1);
      expect(r.body).toEqual({ processed: 1, results: [{ id: D1, status: 'lease_lost' }] });
    });

    it('treats anything but a true from saveDebrief as not saved', async () => {
      const d = deps({ db: { saveDebrief: vi.fn(async () => undefined) } });
      const r = await handleCoachRequest(req('run', { headers: RUN }), d);
      expect(r.body.results).toEqual([{ id: D1, status: 'lease_lost' }]);
    });

    it('reaches the model and saves a ready debrief', async () => {
      const trades = [
        { id: 'uuid-1', date: '2026-12-10', close_time: '2026-12-10T21:40:00Z', symbol: 'XAUUSD', result: 'loss', r_value: -1, pnl_usd: -50 },
        { id: 'uuid-2', date: '2026-12-10', close_time: '2026-12-10T14:00:00Z', symbol: 'XAUUSD', result: 'win', r_value: 2, pnl_usd: 100 },
      ];
      const content = JSON.stringify({
        headline: 'Late gold trade cost you',
        explanation: 'Positive day, one late loss.',
        went_well: ['London win'],
        main_mistake: 'The 21:40 XAUUSD loss came after your cut-off',
        followed_last_focus: 'n/a',
        focus_next: 'No trades after 21:00',
        trade_refs: ['T1'],
      });
      const llm = vi.fn(async () => ({ status: 200, content, usage: { prompt_tokens: 10, completion_tokens: 5 } }));
      const d = deps({
        now: () => new Date('2026-12-11T00:00:00Z'),
        makeGenerateDeps: vi.fn(() => ({
          loadTrades: async (from) => (from === '2026-12-10' ? trades : []),
          loadPreviousFocus: async () => null,
          searchNotes: async () => [],
          llm,
          language: 'en',
          model: 'm',
          timeZone: 'UTC',
        })),
      });
      const r = await handleCoachRequest(req('run', { headers: RUN }), d);
      expect(r.body.results).toEqual([{ id: D1, status: 'ready' }]);
      expect(llm).toHaveBeenCalledTimes(1);
      expect(d.makeGenerateDeps).toHaveBeenCalledWith(CLAIMED, expect.objectContaining({ timezone: 'Asia/Phnom_Penh' }));
      const [savedRow, update] = d.db.saveDebrief.mock.calls[0];
      expect(savedRow).toBe(CLAIMED);
      expect(update.status).toBe('ready');
      expect(update.content.trade_ids).toEqual(['uuid-1']);
      expect(update).not.toHaveProperty('updated_at'); // the database stamps it (coach_debriefs_before_update)
    });

    it('does nothing when there is nothing to claim', async () => {
      const d = deps({ db: { claimNext: vi.fn(async () => []) } });
      const r = await handleCoachRequest(req('run', { headers: RUN }), d);
      expect(r).toEqual({ status: 200, body: { processed: 0, results: [] } });
      expect(d.db.saveDebrief).not.toHaveBeenCalled();
    });
  });

  describe('generate', () => {
    it('needs a signed-in user', async () => {
      expect((await handleCoachRequest(req('generate', { body: { debriefId: D1 } }), deps())).status).toBe(401);
    });

    it('needs a debriefId, and it must be a UUID', async () => {
      const d = deps();
      expect((await handleCoachRequest(req('generate', { body: {}, headers: AUTH }), d)).status).toBe(400);
      expect(await handleCoachRequest(req('generate', { body: { debriefId: 'd1' }, headers: AUTH }), d)).toEqual(badRequest);
      expect(await handleCoachRequest(req('generate', { body: { debriefId: { $ne: null } }, headers: AUTH }), d)).toEqual(badRequest);
      expect(await handleCoachRequest(req('generate', { body: { debriefId: `${D1}&user_id=neq.x` }, headers: AUTH }), d)).toEqual(badRequest);
      expect(d.db.claimOne).not.toHaveBeenCalled();
      expect(d.db.getDebrief).not.toHaveBeenCalled();
    });

    it("404 for someone else's debrief, and for one that does not exist", async () => {
      const d = deps({ db: { getDebrief: vi.fn(async () => ({ id: D1, user_id: 'other' })) } });
      expect((await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), d)).status).toBe(404);
      expect(d.db.claimOne).not.toHaveBeenCalled();
      const none = deps();
      expect((await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), none)).status).toBe(404);
      expect(none.db.claimOne).not.toHaveBeenCalled();
    });

    it('403 coach_off while the user has the coach switched off, before anything is claimed or written', async () => {
      for (const settings of [{ enabled: false, language: 'en' }, { language: 'en' }, null]) {
        const d = deps({ db: {
          getSettings: vi.fn(async () => settings),
          getDebrief: vi.fn(async () => ({ id: D1, user_id: U1, status: 'pending' })),
          claimOne: vi.fn(async () => CLAIMED),
        } });
        expect(await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), d)).toEqual(coachOff);
        expect(d.db.claimOne).not.toHaveBeenCalled();
        expect(d.db.saveDebrief).not.toHaveBeenCalled();
      }
    });

    it('checks the user and the debrief owner before the switch, so a stranger learns nothing', async () => {
      const off = { getSettings: vi.fn(async () => ({ enabled: false })) };
      const signedOut = await handleCoachRequest(req('generate', { body: { debriefId: D1 } }), deps({ db: off }));
      expect(signedOut.status).toBe(401);
      const stranger = deps({ db: { ...off, getDebrief: vi.fn(async () => ({ id: D1, user_id: 'other' })) } });
      expect((await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), stranger)).status).toBe(404);
    });

    it('returns the row as is when it cannot be claimed (already ready or running)', async () => {
      const row = { id: D1, user_id: U1, status: 'ready' };
      const d = deps({ db: { getDebrief: vi.fn(async () => row) } });
      const r = await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), d);
      expect(r).toEqual({ status: 200, body: { debrief: row } });
      expect(d.db.claimOne).toHaveBeenCalledWith(D1, U1);
      expect(d.db.saveDebrief).not.toHaveBeenCalled();
    });

    it('writes a claimed row and answers with the stored row', async () => {
      const pending = { id: D1, user_id: U1, status: 'pending' };
      const stored = { id: D1, user_id: U1, status: 'failed', error: 'no_trades', grade: null };
      const getDebrief = vi.fn().mockResolvedValueOnce(pending).mockResolvedValueOnce(stored);
      const d = deps({ db: { claimOne: vi.fn(async () => CLAIMED), getDebrief } });
      const r = await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), d);
      expect(d.db.claimOne).toHaveBeenCalledWith(D1, U1);
      expect(d.db.saveDebrief.mock.calls[0][0]).toBe(CLAIMED);
      expect(d.db.saveDebrief.mock.calls[0][1].status).toBe('failed');
      expect(getDebrief).toHaveBeenCalledTimes(2); // owner check, then the stored row after the save
      expect(r).toEqual({ status: 200, body: { debrief: stored } });
    });

    it('answers with the stored row, not the dropped result, when the lease was lost', async () => {
      const newer = { id: D1, user_id: U1, status: 'ready', content: { headline: 'written by the worker that kept the claim' } };
      const getDebrief = vi.fn().mockResolvedValueOnce({ id: D1, user_id: U1, status: 'running' }).mockResolvedValueOnce(newer);
      const d = deps({ db: { claimOne: vi.fn(async () => CLAIMED), saveDebrief: vi.fn(async () => false), getDebrief } });
      const r = await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), d);
      expect(r).toEqual({ status: 200, body: { debrief: newer } });
    });

    it('404 when the row is gone after the save', async () => {
      const getDebrief = vi.fn().mockResolvedValueOnce({ id: D1, user_id: U1, status: 'pending' }).mockResolvedValueOnce(null);
      const d = deps({ db: { claimOne: vi.fn(async () => CLAIMED), getDebrief } });
      expect((await handleCoachRequest(req('generate', { body: { debriefId: D1 }, headers: AUTH }), d)).status).toBe(404);
    });
  });

  describe('chat', () => {
    it('needs a signed-in user', async () => {
      expect((await handleCoachRequest(req('chat', { body: { accountId: A1, message: 'hi' } }), deps())).status).toBe(401);
    });

    it('needs an accountId, and ids must be UUIDs', async () => {
      const d = deps();
      expect((await handleCoachRequest(req('chat', { body: { message: 'hi' }, headers: AUTH }), d)).status).toBe(400);
      expect(await handleCoachRequest(req('chat', { body: { accountId: 'a1', message: 'hi' }, headers: AUTH }), d)).toEqual(badRequest);
      expect(await handleCoachRequest(req('chat', { body: { accountId: A1, debriefId: 'd1', message: 'hi' }, headers: AUTH }), d)).toEqual(badRequest);
      expect(await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}.x`, { headers: AUTH }), d)).toEqual(badRequest);
      expect(await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}&debriefId=*`, { headers: AUTH }), d)).toEqual(badRequest);
      expect(d.db.getAccount).not.toHaveBeenCalled();
      expect(d.db.getDebrief).not.toHaveBeenCalled();
    });

    it('answers only GET and POST', async () => {
      for (const method of ['DELETE', 'PUT', 'PATCH']) {
        const d = deps();
        const r = await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}`, { method, headers: AUTH }), d);
        expect(r.status).toBe(404);
        expect(d.db.getAccount).not.toHaveBeenCalled();
      }
    });

    it("404 for someone else's account", async () => {
      const r = await handleCoachRequest(req('chat', { body: { accountId: A2, message: 'hi' }, headers: AUTH }), deps());
      expect(r.status).toBe(404);
    });

    it('404 for a debrief thread on another account', async () => {
      const d = deps({ db: { getDebrief: vi.fn(async () => ({ id: D9, user_id: U1, account_id: A3 })) } });
      const r = await handleCoachRequest(req('chat', { body: { accountId: A1, debriefId: D9, message: 'hi' }, headers: AUTH }), d);
      expect(r.status).toBe(404);
    });

    it("404 for another user's debrief thread", async () => {
      const d = deps({ db: { getDebrief: vi.fn(async () => ({ id: D9, user_id: 'other', account_id: A1 })) } });
      const post = await handleCoachRequest(req('chat', { body: { accountId: A1, debriefId: D9, message: 'hi' }, headers: AUTH }), d);
      expect(post.status).toBe(404);
      const get = await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}&debriefId=${D9}`, { headers: AUTH }), d);
      expect(get.status).toBe(404);
      expect(d.answerChat).not.toHaveBeenCalled();
      expect(d.db.listThread).not.toHaveBeenCalled();
    });

    it('403 coach_off while the user has the coach switched off, on GET and POST', async () => {
      for (const settings of [{ enabled: false, language: 'en' }, { language: 'en' }, null]) {
        const d = deps({ db: { getSettings: vi.fn(async () => settings) } });
        expect(await handleCoachRequest(req('chat', { body: { accountId: A1, message: 'hi' }, headers: AUTH }), d)).toEqual(coachOff);
        expect(await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}`, { headers: AUTH }), d)).toEqual(coachOff);
        expect(d.answerChat).not.toHaveBeenCalled();
        expect(d.db.listThread).not.toHaveBeenCalled();
      }
    });

    it('checks ownership before the switch, so a stranger learns nothing about the account', async () => {
      const d = deps({ db: { getSettings: vi.fn(async () => ({ enabled: false })) } });
      const r = await handleCoachRequest(req('chat', { body: { accountId: A2, message: 'hi' }, headers: AUTH }), d);
      expect(r.status).toBe(404);
    });

    it('POST answers through answerChat with the thread debrief', async () => {
      const debrief = { id: D1, user_id: U1, account_id: A1 };
      const d = deps({ db: { getDebrief: vi.fn(async () => debrief) } });
      const r = await handleCoachRequest(req('chat', { body: { accountId: A1, debriefId: D1, message: 'why?' }, headers: AUTH }), d);
      expect(r).toEqual({ status: 200, body: { reply: 'yo' } });
      expect(d.answerChat.mock.calls[0][0]).toEqual({ message: 'why?', language: 'en', threadDebrief: debrief });
      expect(d.makeChatDeps).toHaveBeenCalledWith(USER, A1, D1, expect.objectContaining({ enabled: true }));
    });

    it("hands the user's language setting to the chat turn, which sizes its token budget from it", async () => {
      const d = deps({ db: { getSettings: vi.fn(async () => ({ enabled: true, language: 'km', timezone: 'Asia/Phnom_Penh' })) } });
      await handleCoachRequest(req('chat', { body: { accountId: A1, message: 'why?' }, headers: AUTH }), d);
      expect(d.answerChat.mock.calls[0][0].language).toBe('km');
    });

    it('GET lists the thread', async () => {
      const d = deps();
      const r = await handleCoachRequest(new Request(`${BASE}/chat?accountId=${A1}`, { headers: AUTH }), d);
      expect(r).toEqual({ status: 200, body: { messages: [{ role: 'user', content: 'hi' }] } });
      expect(d.db.listThread).toHaveBeenCalledWith(U1, A1, null, 50);
    });
  });

  describe('analyze', () => {
    const DAY = '2026-12-10';
    const READY_REPLY = JSON.stringify({
      headline: 'Solid day',
      explanation: 'Two trades, one win.',
      went_well: ['The 21:00 win'],
      main_mistake: 'The 14:00 loss',
      followed_last_focus: 'n/a',
      focus_next: 'Stop after two trades',
      trade_refs: ['T1'],
    });
    const trades = [
      { id: 'uuid-1', date: DAY, close_time: '2026-12-10T14:00:00Z', symbol: 'XAUUSD', result: 'win', r_value: 2, pnl_usd: 100 },
      { id: 'uuid-2', date: DAY, close_time: '2026-12-10T07:00:00Z', symbol: 'XAUUSD', result: 'loss', r_value: -1, pnl_usd: -50 },
    ];
    const writer = (llm) => vi.fn(() => ({
      loadTrades: async () => trades,
      loadPreviousFocus: async () => null,
      searchNotes: async () => [],
      llm,
      language: 'en',
      model: 'm',
      timeZone: 'Asia/Phnom_Penh',
    }));

    it('needs a signed-in user', async () => {
      const d = deps();
      expect((await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY } }), d)).status).toBe(401);
      expect(d.db.spendAnalysis).not.toHaveBeenCalled();
    });

    it('400 for a bad account id or day, before spending', async () => {
      const d = deps();
      for (const body of [{ day: DAY }, { accountId: 'x', day: DAY }, { accountId: A1 }, { accountId: A1, day: 'yesterday' },
        { accountId: A1, day: '2026-13-01' }, { accountId: A1, day: '2026-02-30' }, { accountId: A1, day: 20261210 }]) {
        expect(await handleCoachRequest(req('analyze', { body, headers: AUTH }), d)).toEqual(badRequest);
      }
      expect(d.db.spendAnalysis).not.toHaveBeenCalled();
    });

    it('answers only POST', async () => {
      const d = deps();
      expect((await handleCoachRequest(new Request(`${BASE}/analyze`, { headers: AUTH }), d)).status).toBe(404);
    });

    it('maps each refusal to a status, without writing or refunding', async () => {
      const cases = [
        ['not_found', 404, { error: 'not_found' }],
        ['coach_off', 403, { error: 'coach_off' }],
        ['bad_day', 400, { error: 'bad_day', credits: { left: 3 } }],
        ['no_credits', 429, { error: 'no_credits', credits: { left: 0 } }],
        ['busy', 409, { error: 'busy', credits: { left: 2 } }],
      ];
      for (const [outcome, status, body] of cases) {
        const left = outcome === 'no_credits' ? 0 : outcome === 'busy' ? 2 : outcome === 'bad_day' ? 3 : undefined;
        const d = deps({ db: { spendAnalysis: vi.fn(async () => ({ outcome, ...(left === undefined ? {} : { left }) })) } });
        const r = await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d);
        expect(r).toEqual({ status, body });
        expect(d.db.spendAnalysis).toHaveBeenCalledWith(U1, A1, DAY);
        expect(d.makeGenerateDeps).not.toHaveBeenCalled();
        expect(d.db.refundCredit).not.toHaveBeenCalled();
      }
    });

    it('throws on an outcome it does not know, so the function answers 500', async () => {
      const d = deps({ db: { spendAnalysis: vi.fn(async () => ({ outcome: 'weird' })) } });
      await expect(handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d)).rejects.toThrow(/weird/);
    });

    it('does not mistake an inherited property name for a refusal', async () => {
      for (const outcome of ['toString', 'constructor', '__proto__']) {
        const d = deps({ db: { spendAnalysis: vi.fn(async () => ({ outcome })) } });
        await expect(handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d)).rejects.toThrow(/unexpected spend outcome/);
        expect(d.db.refundCredit).not.toHaveBeenCalled();
      }
    });

    it('writes the claimed row, keeps the credit and answers with the stored row', async () => {
      const stored = { id: D1, user_id: U1, status: 'ready', grade: 'B' };
      const llm = vi.fn(async () => ({ status: 200, content: READY_REPLY, usage: { prompt_tokens: 1, completion_tokens: 1 } }));
      const d = deps({ now: () => new Date('2026-12-11T00:00:00Z'), makeGenerateDeps: writer(llm), db: { getDebrief: vi.fn(async () => stored) } });
      const r = await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d);
      expect(d.db.saveDebrief.mock.calls[0][0]).toBe(CLAIMED);
      expect(d.db.saveDebrief.mock.calls[0][1].status).toBe('ready');
      expect(d.db.refundCredit).not.toHaveBeenCalled();
      expect(d.db.getDebrief).toHaveBeenCalledWith(D1);
      expect(r).toEqual({ status: 200, body: { debrief: stored, credits: { left: 2, refunded: false } } });
    });

    it('refunds when the model fails (the row is left to retry on its own)', async () => {
      const stored = { id: D1, user_id: U1, status: 'pending', error: 'ai_unavailable' };
      const d = deps({ now: () => new Date('2026-12-11T00:00:00Z'), makeGenerateDeps: writer(vi.fn(async () => ({ status: 502, body: { error: 'down' } }))), db: { getDebrief: vi.fn(async () => stored) } });
      const r = await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d);
      expect(d.db.saveDebrief.mock.calls[0][1].status).toBe('pending');
      expect(d.db.refundCredit).toHaveBeenCalledWith('use-1');
      expect(r).toEqual({ status: 200, body: { debrief: stored, credits: { left: 3, refunded: true } } });
    });

    it('refunds when the lease was lost, even if the dropped result was ready', async () => {
      const llm = vi.fn(async () => ({ status: 200, content: READY_REPLY, usage: {} }));
      const d = deps({ now: () => new Date('2026-12-11T00:00:00Z'), makeGenerateDeps: writer(llm), db: { saveDebrief: vi.fn(async () => false), getDebrief: vi.fn(async () => ({ id: D1 })) } });
      const r = await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d);
      expect(d.db.refundCredit).toHaveBeenCalledWith('use-1');
      expect(r.body.credits).toEqual({ left: 3, refunded: true });
    });

    it('refunds and rethrows when writing throws', async () => {
      const d = deps({ makeGenerateDeps: vi.fn(() => { throw new Error('boom'); }) });
      await expect(handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d)).rejects.toThrow('boom');
      expect(d.db.refundCredit).toHaveBeenCalledWith('use-1');
    });

    it('still answers when the refund itself fails: 200, credit not given back, failure logged', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const stored = { id: D1, user_id: U1, status: 'pending', error: 'ai_unavailable' };
        const d = deps({
          now: () => new Date('2026-12-11T00:00:00Z'),
          makeGenerateDeps: writer(vi.fn(async () => ({ status: 502, body: { error: 'down' } }))),
          db: { getDebrief: vi.fn(async () => stored), refundCredit: vi.fn(async () => { throw new Error('db down'); }) },
        });
        const r = await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d);
        expect(d.db.refundCredit).toHaveBeenCalledWith('use-1');
        expect(r).toEqual({ status: 200, body: { debrief: stored, credits: { left: 2, refunded: false } } });
        expect(warn).toHaveBeenCalledWith('coach: refund failed', { creditUseId: 'use-1', message: 'db down' });
      } finally {
        warn.mockRestore();
      }
    });

    it("rethrows the write's own error, not the refund's, when both fail", async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const d = deps({
          makeGenerateDeps: vi.fn(() => { throw new Error('boom'); }),
          db: { refundCredit: vi.fn(async () => { throw new Error('db down'); }) },
        });
        await expect(handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d)).rejects.toThrow('boom');
        expect(d.db.refundCredit).toHaveBeenCalledWith('use-1');
      } finally {
        warn.mockRestore();
      }
    });

    it('reports a refund the database did not make (false) as not refunded, with no credit added back', async () => {
      const stored = { id: D1, user_id: U1, status: 'pending', error: 'ai_unavailable' };
      const d = deps({
        now: () => new Date('2026-12-11T00:00:00Z'),
        makeGenerateDeps: writer(vi.fn(async () => ({ status: 502, body: { error: 'down' } }))),
        db: { getDebrief: vi.fn(async () => stored), refundCredit: vi.fn(async () => false) },
      });
      const r = await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d);
      expect(r).toEqual({ status: 200, body: { debrief: stored, credits: { left: 2, refunded: false } } });
    });

    it('404 when the row is gone after the write, like generate', async () => {
      const llm = vi.fn(async () => ({ status: 200, content: READY_REPLY, usage: {} }));
      const d = deps({ now: () => new Date('2026-12-11T00:00:00Z'), makeGenerateDeps: writer(llm) });
      expect(await handleCoachRequest(req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH }), d)).toEqual({ status: 404, body: { error: 'not_found' } });
    });

    describe('automatic rewrite cap', () => {
      // A day that already has text: writing it again is a rewrite, which debrief.js counts as a regeneration.
      const REWRITE = { ...CLAIMED, content: { headline: 'old' }, regenerations: 1 };
      const spendRewrite = (row) => vi.fn(async () => ({ outcome: 'ok', debrief: row, credit_use_id: 'use-1', left: 2 }));
      const analyzeReq = () => req('analyze', { body: { accountId: A1, day: DAY }, headers: AUTH });

      it('a manual rewrite keeps the count where it was', async () => {
        const llm = vi.fn(async () => ({ status: 200, content: READY_REPLY, usage: {} }));
        const d = deps({ now: () => new Date('2026-12-11T00:00:00Z'), makeGenerateDeps: writer(llm), db: { spendAnalysis: spendRewrite(REWRITE), getDebrief: vi.fn(async () => ({ id: D1 })) } });
        await handleCoachRequest(analyzeReq(), d);
        const update = d.db.saveDebrief.mock.calls[0][1];
        expect(update.status).toBe('ready');
        expect(update.regenerations).toBe(1);
      });

      it('a manual rewrite that keeps failing does not bump the count either', async () => {
        // attempts 3 is the failure path that otherwise ends 'ready' with regenerations + 1.
        const row = { ...REWRITE, attempts: 3 };
        const d = deps({
          now: () => new Date('2026-12-11T00:00:00Z'),
          makeGenerateDeps: writer(vi.fn(async () => ({ status: 502, body: { error: 'down' } }))),
          db: { spendAnalysis: spendRewrite(row), getDebrief: vi.fn(async () => ({ id: D1 })) },
        });
        await handleCoachRequest(analyzeReq(), d);
        const update = d.db.saveDebrief.mock.calls[0][1];
        expect(update.status).toBe('ready');
        expect(update.regenerations).toBe(1);
      });

      it('refunds a rewrite that fell back to its old text (ready, but with an error)', async () => {
        const row = { ...REWRITE, attempts: 3 };
        const stored = { id: D1, user_id: U1, status: 'ready', error: 'ai_unavailable' };
        const d = deps({
          now: () => new Date('2026-12-11T00:00:00Z'),
          makeGenerateDeps: writer(vi.fn(async () => ({ status: 502, body: { error: 'down' } }))),
          db: { spendAnalysis: spendRewrite(row), getDebrief: vi.fn(async () => stored) },
        });
        const r = await handleCoachRequest(analyzeReq(), d);
        const update = d.db.saveDebrief.mock.calls[0][1];
        expect(update).toMatchObject({ status: 'ready', error: 'ai_unavailable' });
        expect(d.db.refundCredit).toHaveBeenCalledWith('use-1');
        expect(r).toEqual({ status: 200, body: { debrief: stored, credits: { left: 3, refunded: true } } });
      });

      it('a failed manual rewrite with attempts left carries no count change', async () => {
        const d = deps({
          now: () => new Date('2026-12-11T00:00:00Z'),
          makeGenerateDeps: writer(vi.fn(async () => ({ status: 502, body: { error: 'down' } }))),
          db: { spendAnalysis: spendRewrite(REWRITE), getDebrief: vi.fn(async () => ({ id: D1 })) },
        });
        await handleCoachRequest(analyzeReq(), d);
        const update = d.db.saveDebrief.mock.calls[0][1];
        expect(update.status).toBe('stale');
        expect(update.regenerations ?? 1).toBe(1);
      });

      it('the automatic run still counts a rewrite', async () => {
        const llm = vi.fn(async () => ({ status: 200, content: READY_REPLY, usage: {} }));
        const d = deps({ now: () => new Date('2026-12-11T00:00:00Z'), makeGenerateDeps: writer(llm), db: { claimNext: vi.fn(async () => [REWRITE]) } });
        await handleCoachRequest(req('run', { headers: RUN }), d);
        expect(d.db.saveDebrief.mock.calls[0][1].regenerations).toBe(2);
      });
    });
  });

  describe('brief & playbook', () => {
    const sampleTrades = [
      { id: 't1', date: '2026-12-10', symbol: 'XAUUSD', session: 'London', direction: 'sell', result: 'win', pnl_usd: 150, r_value: 2, lot_size: 0.1, open_time: '2026-12-10T08:00:00Z', close_time: '2026-12-10T08:20:00Z' },
      { id: 't2', date: '2026-12-10', symbol: 'XAUUSD', session: 'London', direction: 'sell', result: 'win', pnl_usd: 120, r_value: 1.5, lot_size: 0.1, open_time: '2026-12-10T09:00:00Z', close_time: '2026-12-10T09:20:00Z' },
      { id: 't3', date: '2026-12-10', symbol: 'XAUUSD', session: 'London', direction: 'sell', result: 'win', pnl_usd: 90, r_value: 1.2, lot_size: 0.1, open_time: '2026-12-10T10:00:00Z', close_time: '2026-12-10T10:20:00Z' },
    ];

    it('GET /brief returns deterministic pre-session brief for the owner', async () => {
      const d = deps({
        makeBriefDeps: () => ({
          today: '2026-12-15',
          loadTrades: async () => sampleTrades,
          loadHighImpactEvents: async () => [
            { currency: 'USD', title: 'Core CPI m/m', impact: 'high', all_day: false, starts_at: '2026-12-15T13:30:00Z' },
          ],
          loadLatestDebrief: async () => ({ period_start: '2026-12-14', content: { focus_next: 'Max 3 trades.' } }),
        }),
      });
      const r = await handleCoachRequest(new Request(`${BASE}/brief?accountId=${A1}`, { headers: AUTH }), d);
      expect(r.status).toBe(200);
      expect(r.body.brief.active_focus).toBe('Max 3 trades.');
      expect(r.body.brief.news_blackouts).toHaveLength(1);
    });

    it('GET /playbook returns deterministic audit and POST /playbook adds AI executive memo', async () => {
      const memoJson = JSON.stringify({
        headline: 'Strong London gold edge',
        executive_summary: 'Three winning trades totaling +$360.',
        trade_more: ['London XAUUSD sells'],
        stop_doing: ['None flagged'],
        top_priority_rule: 'Keep lot sizing constant.',
        prop_verdict: 'Consistent positive expectancy.',
      });
      const d = deps({
        makePlaybookDeps: () => ({
          today: '2026-12-15',
          loadTrades: async () => sampleTrades,
          loadHighImpactEvents: async () => [],
          llm: vi.fn(async () => ({ status: 200, content: memoJson })),
        }),
      });
      const getRes = await handleCoachRequest(new Request(`${BASE}/playbook?accountId=${A1}&range=30d`, { headers: AUTH }), d);
      expect(getRes.status).toBe(200);
      expect(getRes.body.audit.overview.net_pnl).toBe(360);

      const postRes = await handleCoachRequest(req('playbook', { body: { accountId: A1, range: '30d' }, headers: AUTH }), d);
      expect(postRes.status).toBe(200);
      expect(postRes.body.memo.headline).toBe('Strong London gold edge');
    });

    it('POST /playbook stops before the model call when the daily quota is spent', async () => {
      const llm = vi.fn();
      const d = deps({
        makePlaybookDeps: () => ({
          today: '2026-12-15',
          loadTrades: async () => sampleTrades,
          loadHighImpactEvents: async () => [],
          consumeQuota: async () => false,
          llm,
        }),
      });
      const res = await handleCoachRequest(req('playbook', { body: { accountId: A1, range: '30d' }, headers: AUTH }), d);
      expect(res).toEqual({ status: 429, body: { error: 'coach_daily_limit' } });
      expect(llm).not.toHaveBeenCalled();
    });

    it('POST /playbook returns 400 no_trades when window is empty', async () => {
      const d = deps({
        makePlaybookDeps: () => ({
          today: '2026-12-15',
          loadTrades: async () => [],
          loadHighImpactEvents: async () => [],
          llm: vi.fn(),
        }),
      });
      const res = await handleCoachRequest(req('playbook', { body: { accountId: A1, range: 'month' }, headers: AUTH }), d);
      expect(res).toEqual({ status: 400, body: { error: 'no_trades' } });
    });

    it('GET /playbook includes savedMemo when persisted and POST persists memo', async () => {
      const savedMemo = { headline: 'Cached audit', executive_summary: 'Persisted.', trade_more: [], stop_doing: [], top_priority_rule: 'Cap 3.', prop_verdict: 'Ready.' };
      const savePlaybookAudit = vi.fn(async () => ({ updated_at: '2026-12-15T10:00:00Z' }));
      const d = deps({
        db: {
          getPlaybookAudit: vi.fn(async () => ({ memo: savedMemo, updated_at: '2026-12-15T09:00:00Z' })),
          savePlaybookAudit,
        },
        makePlaybookDeps: () => ({
          today: '2026-12-15',
          loadTrades: async () => sampleTrades,
          loadHighImpactEvents: async () => [],
          llm: vi.fn(async () => ({ status: 200, content: JSON.stringify(savedMemo), model: 'gemini-3.5-flash' })),
        }),
      });
      const getRes = await handleCoachRequest(new Request(`${BASE}/playbook?accountId=${A1}&range=90d`, { headers: AUTH }), d);
      expect(getRes.status).toBe(200);
      expect(getRes.body.savedMemo).toEqual(savedMemo);
      expect(getRes.body.savedAt).toBe('2026-12-15T09:00:00Z');

      const postRes = await handleCoachRequest(req('playbook', { body: { accountId: A1, range: '90d' }, headers: AUTH }), d);
      expect(postRes.status).toBe(200);
      expect(savePlaybookAudit).toHaveBeenCalledTimes(1);
      expect(postRes.body.savedAt).toBe('2026-12-15T10:00:00Z');
    });

    it('supports /threads GET, PATCH, DELETE and streaming SSE POST /chat', async () => {
      const T1 = id('71');
      const d = deps({
        db: {
          listThreads: vi.fn(async () => [{ id: T1, title: 'Gold leaks' }]),
          renameThread: vi.fn(async (_u, tid, title) => ({ id: tid, title })),
          deleteThread: vi.fn(async () => {}),
          createThread: vi.fn(async (_u, _a, _d, title) => ({ id: T1, title })),
        },
        streamChat: vi.fn(async ({ onEvent }) => {
          onEvent('delta', { text: 'Streamed reply.' });
          return { status: 200, body: { reply: 'Streamed reply.', toolsUsed: [], referencedTrades: [] } };
        }),
      });

      const listRes = await handleCoachRequest(new Request(`${BASE}/threads?accountId=${A1}`, { headers: AUTH }), d);
      expect(listRes).toEqual({ status: 200, body: { threads: [{ id: T1, title: 'Gold leaks' }] } });

      const patchRes = await handleCoachRequest(req('threads', { method: 'PATCH', body: { threadId: T1, title: 'Renamed' }, headers: AUTH }), d);
      expect(patchRes).toEqual({ status: 200, body: { thread: { id: T1, title: 'Renamed' } } });

      const delRes = await handleCoachRequest(new Request(`${BASE}/threads?threadId=${T1}`, { method: 'DELETE', headers: AUTH }), d);
      expect(delRes).toEqual({ status: 200, body: { ok: true } });

      const streamRes = await handleCoachRequest(
        req('chat', { body: { accountId: A1, message: 'Check gold', newThread: true, stream: true }, headers: AUTH }),
        d,
      );
      expect(streamRes.status).toBe(200);
      expect(streamRes.stream).toBeInstanceOf(ReadableStream);
      const raw = await new Response(streamRes.stream).text();
      expect(raw).toContain('event: thread');
      expect(raw).toContain('event: delta');
      expect(raw).toContain('Streamed reply.');
      expect(raw).toContain('event: done');
    });
  });

  it('unknown route: 404', async () => {
    expect((await handleCoachRequest(req('nope', { headers: AUTH }), deps())).status).toBe(404);
  });
});
