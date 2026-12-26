import { describe, expect, it, vi } from 'vitest';
import { createCoachLlm, DAILY_DEBRIEF_SCHEMA, geminiChat } from './llm.js';

function okJson(data) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(data),
  };
}

function errJson(status, msg) {
  return {
    ok: false,
    status,
    text: async () => JSON.stringify({ error: { message: msg } }),
  };
}

describe('geminiChat', () => {
  it('sends systemInstruction, responseSchema, and parses non-thought parts + usage', async () => {
    const fetchImpl = vi.fn(async () => okJson({
      candidates: [{
        finishReason: 'STOP',
        content: {
          parts: [
            { thought: true, text: 'internal reasoning' },
            { text: '{"headline":"Solid session"}' },
          ],
        },
      }],
      usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 45 },
    }));

    const res = await geminiChat({
      apiKey: 'g-key',
      model: 'gemini-3.5-flash',
      system: 'sys',
      user: 'usr',
      temperature: 0.15,
      maxTokens: 900,
      responseSchema: DAILY_DEBRIEF_SCHEMA,
      fetchImpl,
    });

    expect(res).toEqual({
      status: 200,
      content: '{"headline":"Solid session"}',
      usage: { prompt_tokens: 150, completion_tokens: 45 },
      finish_reason: 'stop',
      model: 'gemini-3.5-flash',
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain('gemini-3.5-flash:generateContent');
    const body = JSON.parse(init.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toEqual(DAILY_DEBRIEF_SCHEMA);
    expect(body.generationConfig.temperature).toBe(0.15);
  });

  it('maps MAX_TOKENS finishReason to length', async () => {
    const fetchImpl = vi.fn(async () => okJson({
      candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'partial' }] } }],
    }));
    const res = await geminiChat({ apiKey: 'g-key', system: 's', user: 'u', fetchImpl });
    expect(res.finish_reason).toBe('length');
  });
});

describe('createCoachLlm', () => {
  it('falls back across Gemini models on 429 and then to SEA-LION if all Gemini fail', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(errJson(429, 'quota'))
      .mockResolvedValueOnce(errJson(503, 'overloaded'))
      .mockResolvedValueOnce(okJson({
        choices: [{ message: { content: 'SEA-LION rescue' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 20, completion_tokens: 10 },
      }));

    const llm = createCoachLlm({
      geminiApiKey: 'g-key',
      geminiModels: ['gemini-3.5-flash', 'gemini-3.1-flash-lite'],
      nextSealionKey: () => 'sl-key',
      sealionModel: 'sl-model',
      fetchImpl,
    });

    const res = await llm({ system: 'sys', user: 'usr', temperature: 0.35, maxTokens: 600 });
    expect(res.status).toBe(200);
    expect(res.content).toBe('SEA-LION rescue');
    expect(res.model).toBe('sl-model');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('uses Gemini primary directly when healthy', async () => {
    const fetchImpl = vi.fn(async () => okJson({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Gemini win' }] } }],
      usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20 },
    }));
    const llm = createCoachLlm({
      geminiApiKey: 'g-key',
      geminiModels: ['gemini-3.5-flash'],
      nextSealionKey: () => 'sl-key',
      fetchImpl,
    });
    const res = await llm({ system: 'sys', user: 'usr' });
    expect(res.status).toBe(200);
    expect(res.content).toBe('Gemini win');
    expect(res.model).toBe('gemini-3.5-flash');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries Gemini once without thinkingConfig on HTTP 400 invalid thinking error', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(errJson(400, 'Unknown name "thinkingLevel" in thinkingConfig'))
      .mockResolvedValueOnce(okJson({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Recovered without thinking' }] } }],
      }));
    const res = await geminiChat({ apiKey: 'g-key', model: 'gemini-3.1-flash-lite', system: 's', user: 'u', fetchImpl });
    expect(res.status).toBe(200);
    expect(res.content).toBe('Recovered without thinking');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(secondBody.generationConfig.thinkingConfig).toBeUndefined();
  });

  it('parses functionCall tool turns via llm.withTools', async () => {
    const fetchImpl = vi.fn(async () => okJson({
      candidates: [{
        finishReason: 'STOP',
        content: {
          parts: [{ functionCall: { name: 'get_behavioral_leaks', args: { range: '30d' } } }],
        },
      }],
    }));
    const llm = createCoachLlm({ geminiApiKey: 'g-key', geminiModels: ['gemini-3.5-flash'], fetchImpl });
    expect(llm.supportsTools).toBe(true);
    const res = await llm.withTools({
      system: 'sys',
      contents: [{ role: 'user', parts: [{ text: 'leaks?' }] }],
      tools: [{ name: 'get_behavioral_leaks', description: 'leaks' }],
    });
    expect(res.status).toBe(200);
    expect(res.toolCalls).toEqual([{ name: 'get_behavioral_leaks', args: { range: '30d' } }]);
  });

  it('streams SSE chunks via llm.stream', async () => {
    const encoder = new TextEncoder();
    const sse = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"trader."}]},"finishReason":"STOP"}]}\n\n',
    ].join('');
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(ctrl) {
          ctrl.enqueue(encoder.encode(sse));
          ctrl.close();
        },
      }),
    }));
    const llm = createCoachLlm({ geminiApiKey: 'g-key', geminiModels: ['gemini-3.5-flash'], fetchImpl });
    const chunks = [];
    const res = await llm.stream({ system: 'sys', user: 'hi', onDelta: (c) => chunks.push(c) });
    expect(res.status).toBe(200);
    expect(chunks).toEqual(['Hello ', 'trader.']);
    expect(res.content).toBe('Hello trader.');
  });
});
