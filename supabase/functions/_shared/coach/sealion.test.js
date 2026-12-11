import { describe, expect, it, vi } from 'vitest';
import { FAST_MODEL, keyRotator, parseApiKeys, sealionChat } from './sealion.js';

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
    expect(r).toEqual({ status: 200, content: 'hello', usage: { prompt_tokens: 120, completion_tokens: 30 }, finish_reason: null });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.sea-lion.ai/v1/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.model).toBe(FAST_MODEL);
    expect(body.max_tokens).toBe(50);
    expect(body.messages).toEqual([{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }]);
    expect(init.headers.Authorization).toBe('Bearer k');
  });

  it('returns the finish_reason, so a reply cut off at max_tokens can be told from a finished one', async () => {
    const reply = (finish_reason) => vi.fn().mockResolvedValue(okResponse({
      choices: [{ message: { content: 'text' }, finish_reason }],
      usage: { prompt_tokens: 1, completion_tokens: 900 },
    }));
    const cut = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl: reply('length') });
    expect(cut).toEqual({ status: 200, content: 'text', usage: { prompt_tokens: 1, completion_tokens: 900 }, finish_reason: 'length' });
    const done = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl: reply('stop') });
    expect(done.finish_reason).toBe('stop');
  });

  it('has a null finish_reason when the body has none or is not JSON', async () => {
    const none = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl: vi.fn().mockResolvedValue(okResponse({ choices: [{ message: { content: 'x' } }] })) });
    expect(none.finish_reason).toBeNull();
    const raw = await sealionChat({ apiKey: 'k', system: 's', user: 'u', fetchImpl: vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => 'plain text' }) });
    expect(raw).toMatchObject({ status: 200, content: 'plain text', finish_reason: null });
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

describe('parseApiKeys', () => {
  it('splits lists on commas, whitespace and newlines, trims, and drops duplicates and blanks', () => {
    expect(parseApiKeys('a, b,,a\n c ', 'b', undefined, null, '  ', 'd')).toEqual(['a', 'b', 'c', 'd']);
  });

  it('returns an empty list when nothing is set', () => {
    expect(parseApiKeys(undefined, '')).toEqual([]);
  });
});

describe('keyRotator', () => {
  it('cycles through every key from the given start', () => {
    const next = keyRotator(['a', 'b', 'c'], 1);
    expect([next(), next(), next(), next()]).toEqual(['b', 'c', 'a', 'b']);
  });

  it('wraps a start past the end and gives an empty key when there are none', () => {
    expect(keyRotator(['a', 'b'], 5)()).toBe('b');
    expect(keyRotator([])()).toBe('');
  });
});
