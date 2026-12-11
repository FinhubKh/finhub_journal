import { describe, expect, it, vi } from 'vitest';
import { FAST_MODEL, sealionChat } from './sealion.js';

function okResponse(body) {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
}

describe('sealionChat', () => {
  it('refuses without an API key', async () => {
    const fetchImpl = vi.fn();
    const r = await sealionChat({ apiKey: '', system: 's', user: 'u', fetchImpl });
    expect(r.status).toBe(500);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('posts system + user messages and returns content and usage', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse({
      choices: [{ message: { content: ' hello ' } }],
      usage: { prompt_tokens: 120, completion_tokens: 30 },
    }));
    const r = await sealionChat({ apiKey: 'k', system: 'sys', user: 'usr', maxTokens: 50, fetchImpl });
    expect(r).toEqual({ status: 200, content: 'hello', usage: { prompt_tokens: 120, completion_tokens: 30 } });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.sea-lion.ai/v1/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.model).toBe(FAST_MODEL);
    expect(body.max_tokens).toBe(50);
    expect(body.messages).toEqual([{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }]);
    expect(init.headers.Authorization).toBe('Bearer k');
  });

  it('falls back to reasoning_content when content is empty', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse({ choices: [{ message: { content: '', reasoning_content: 'r' } }] }));
    const r = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl });
    expect(r.content).toBe('r');
    expect(r.usage).toEqual({ prompt_tokens: 0, completion_tokens: 0 });
  });

  it('returns 502 with the provider message on an error status', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 429, text: async () => JSON.stringify({ error: { message: 'Rate limited' } }) });
    const r = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl });
    expect(r).toEqual({ status: 502, body: { error: 'Rate limited' } });
  });

  it('returns 504 when the request is aborted', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const r = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl });
    expect(r.status).toBe(504);
  });

  it('returns 502 instead of throwing when reading the body fails', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => { throw new Error('stream reset'); },
    });
    const r = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl });
    expect(r).toEqual({ status: 502, body: { error: 'stream reset' } });
  });

  it('keeps the timeout running while the body is read', async () => {
    const fetchImpl = vi.fn(async (_url, init) => ({
      ok: true,
      status: 200,
      text: () => new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }),
    }));
    const r = await sealionChat({ apiKey: 'k', system: 's', user: 'u', timeoutMs: 20, fetchImpl });
    expect(r.status).toBe(504);
  }, 1000);
});
