// backend/api/__tests__/investor-connect-handler.test.mjs
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  handleConnectInvestorCredentials,
  handleInvestorVerifyStatus,
} from '../investor-connect-handler.mjs';

const KEY = 'a'.repeat(64);
const DEPS = {
  supabaseUrl: 'https://example.supabase.co',
  anonKey: 'anon-key',
  serviceKey: 'service-key',
  encryptionKey: KEY,
  bridgeUrl: 'https://bridge.internal',
  bridgeServiceToken: 'bridge-secret-token',
};

function makeReq(token, body, query = {}) {
  return { headers: { authorization: token ? `Bearer ${token}` : '' }, body, query };
}

describe('handleConnectInvestorCredentials', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rejects when no bearer token is present', async () => {
    const result = await handleConnectInvestorCredentials(makeReq(null, {}), DEPS);
    expect(result.status).toBe(401);
  });

  it('saves credentials, queues verify, and returns job_id', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'user-1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'acct-1' }] })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'cred-1' }] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ job_id: 'verify-1' }) });
    vi.stubGlobal('fetch', fetchMock);

    const result = await handleConnectInvestorCredentials(
      makeReq('good-token', {
        trading_account_id: 'acct-1',
        broker_server: 'Broker-Live',
        login: '12345',
        investor_password: 'secret',
      }),
      DEPS,
    );

    expect(result.status).toBe(202);
    expect(result.body).toEqual({
      verifying: true,
      job_id: 'verify-1',
      trading_account_id: 'acct-1',
      broker_server: 'Broker-Live',
      login: '12345',
    });
    expect(fetchMock.mock.calls[3][0]).toBe('https://bridge.internal/jobs/verify');
    const verifyBody = JSON.parse(fetchMock.mock.calls[3][1].body);
    expect(verifyBody).toEqual({
      trading_account_id: 'acct-1',
    });
  });

  it('deletes credentials and returns 502 when bridge verify enqueue fails', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'user-1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'acct-1' }] })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'cred-1' }] })
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED'))
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    const result = await handleConnectInvestorCredentials(
      makeReq('good-token', {
        trading_account_id: 'acct-1',
        broker_server: 'Broker-Live',
        login: '12345',
        investor_password: 'secret',
      }),
      DEPS,
    );

    expect(result.status).toBe(502);
    expect(result.body.error).toMatch(/verify/i);
  });
});

describe('handleInvestorVerifyStatus', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns pending while bridge result is pending', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'user-1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ trading_account_id: 'acct-1' }] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'pending' }) });
    vi.stubGlobal('fetch', fetchMock);

    const result = await handleInvestorVerifyStatus(
      makeReq('good-token', null, { job_id: 'verify-1', trading_account_id: 'acct-1' }),
      DEPS,
    );
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ status: 'pending' });
  });

  it('returns ok on successful verify', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'user-1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ trading_account_id: 'acct-1' }] })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'done', ok: true, trading_account_id: 'acct-1' }) });
    vi.stubGlobal('fetch', fetchMock);

    const result = await handleInvestorVerifyStatus(
      makeReq('good-token', null, { job_id: 'verify-1', trading_account_id: 'acct-1' }),
      DEPS,
    );
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ status: 'ok' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('deletes credentials and returns failed on login rejection', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'user-1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ trading_account_id: 'acct-1' }] })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: 'done',
          ok: false,
          error: 'Login failed — check broker server, MT5 login, and investor password',
          error_code: 'invalid_credentials',
        }),
      })
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    const result = await handleInvestorVerifyStatus(
      makeReq('good-token', null, { job_id: 'verify-1', trading_account_id: 'acct-1' }),
      DEPS,
    );
    expect(result.status).toBe(200);
    expect(result.body.status).toBe('failed');
    expect(result.body.error).toMatch(/broker server/i);
    expect(fetchMock.mock.calls[3][1].method).toBe('DELETE');
  });
});

describe('verify failure classification', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function run(result) {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'user-1' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ trading_account_id: 'acct-1' }] })
      .mockResolvedValueOnce({ ok: true, json: async () => result })
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const out = await handleInvestorVerifyStatus(
      makeReq('good-token', null, { job_id: 'verify-1', trading_account_id: 'acct-1' }), DEPS);
    return { body: out.body, deleted: fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE') };
  }
  const failed = (extra) => ({ status: 'done', ok: false, ...extra });
  const LOGIN = 'Login failed — check broker server, MetaTrader login, and investor password';

  it.each([
    failed({ error_code: 'verify_unavailable', error: 'Invalid account' }),
    failed({ error_code: 'terminal_error', error: "Our sync server couldn't start MetaTrader" }),
    failed({ error_code: 'something_new', error: 'x' }),
    failed({ error: 'Could not verify right now — bridge busy or unreachable. Try again.' }),
    failed({ error: LOGIN }),
    failed({ error: `${LOGIN} (Authorization failed (not connected to trade server — company=X))` }),
    failed({ error: `${LOGIN} (MT4 not connected to X (check server name / investor password))` }),
    failed({ error: 'Bridge terminal error: invalid account' }),
    failed({}),
    {},
  ])('keeps credentials for %j', async (result) => {
    const { body, deleted } = await run(result);
    expect(deleted).toBe(false);
    expect(body.status).toBe('failed');
    expect(body.credentials_kept).toBe(true);
    expect(body.error).toMatch(/saved/i);
  });

  it.each([
    failed({ error_code: 'invalid_credentials', error: LOGIN }),
    failed({ error: `${LOGIN} (Invalid account)` }),
    failed({ error: `${LOGIN} (Terminal: Authorization failed)` }),
    failed({ error: 'Invalid password' }),
  ])('deletes credentials for %j', async (result) => {
    const { body, deleted } = await run(result);
    expect(deleted).toBe(true);
    expect(body).toEqual({ status: 'failed', error: result.error });
  });
});
