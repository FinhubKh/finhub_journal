/**
 * Multi-provider LLM client for FinHubKH AI Advisor.
 * - Uses Gemini (structured JSON, native function/tool calling, and SSE token streaming) when GEMINI_API_KEY is set.
 * - Gracefully retries a model without `thinkingConfig` if it returns HTTP 400 (unsupported parameter).
 * - Falls back seamlessly to SEA-LION when Gemini is unavailable or rate-limited.
 * Never throws: returns { status: 200, content, usage, finish_reason, model } or { status, body: { error } }.
 */
import { FAST_MODEL, sealionChat } from './sealion.js';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_COACH_GEMINI_MODELS = Object.freeze([
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
]);
export const GEMINI_TIMEOUT_MS = 18_000;
export const GEMINI_STREAM_TIMEOUT_MS = 45_000;
export const SEALION_FALLBACK_TIMEOUT_MS = 22_000;
const RETRYABLE_HTTP = new Set([404, 429, 500, 502, 503, 504]);

export const DAILY_DEBRIEF_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    headline: { type: 'STRING' },
    explanation: { type: 'STRING' },
    went_well: { type: 'ARRAY', items: { type: 'STRING' } },
    main_mistake: { type: 'STRING' },
    followed_last_focus: { type: 'STRING', enum: ['yes', 'partly', 'no', 'n/a'] },
    focus_next: { type: 'STRING' },
    trade_refs: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['headline', 'explanation', 'went_well', 'main_mistake', 'followed_last_focus', 'focus_next', 'trade_refs'],
});

export const WEEKLY_DEBRIEF_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    ...DAILY_DEBRIEF_SCHEMA.properties,
    patterns: { type: 'ARRAY', items: { type: 'STRING' } },
    week_vs_baseline: { type: 'STRING' },
  },
  required: [...DAILY_DEBRIEF_SCHEMA.required, 'patterns', 'week_vs_baseline'],
});

export const PLAYBOOK_MEMO_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    headline: { type: 'STRING' },
    executive_summary: { type: 'STRING' },
    trade_more: { type: 'ARRAY', items: { type: 'STRING' } },
    stop_doing: { type: 'ARRAY', items: { type: 'STRING' } },
    top_priority_rule: { type: 'STRING' },
    prop_verdict: { type: 'STRING' },
  },
  required: ['headline', 'executive_summary', 'trade_more', 'stop_doing', 'top_priority_rule', 'prop_verdict'],
});

function mapFinishReason(reason) {
  if (!reason) return null;
  const upper = String(reason).toUpperCase();
  if (upper === 'MAX_TOKENS') return 'length';
  if (upper === 'STOP') return 'stop';
  return String(reason).toLowerCase();
}

function buildGeminiBody({ system, contents, temperature, maxTokens, responseSchema, tools, includeThinking }) {
  const generationConfig = {
    temperature,
    maxOutputTokens: maxTokens,
  };
  if (includeThinking) {
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }
  if (responseSchema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = responseSchema;
  }
  const body = {
    systemInstruction: { parts: [{ text: String(system || '') }] },
    contents,
    generationConfig,
  };
  if (Array.isArray(tools) && tools.length) {
    body.tools = [{ functionDeclarations: tools }];
  }
  return body;
}

function parseGeminiError(status, rawText) {
  let message = `Gemini request failed (${status})`;
  try {
    const errBody = JSON.parse(rawText);
    message = errBody?.error?.message || message;
  } catch {
    // keep default
  }
  return message;
}

function extractGeminiCandidate(data) {
  const cand = data?.candidates?.[0] || {};
  const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
  const text = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('');
  const toolCalls = parts
    .filter((p) => p?.functionCall && typeof p.functionCall.name === 'string')
    .map((p) => ({
      name: p.functionCall.name,
      args: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {},
    }));
  const usage = {
    prompt_tokens: Number(data?.usageMetadata?.promptTokenCount) || 0,
    completion_tokens: Number(data?.usageMetadata?.candidatesTokenCount) || 0,
  };
  return {
    text,
    toolCalls,
    parts,
    usage,
    finish_reason: mapFinishReason(cand.finishReason),
  };
}

async function fetchGeminiOnce({ url, apiKey, payload, timeoutMs, fetchImpl }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const rawText = await res.text();
    return { res, rawText };
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      return { error: { status: 504, body: { error: 'AI took too long. Please try again.' } } };
    }
    return { error: { status: 502, body: { error: err?.message || 'Gemini request failed' } } };
  } finally {
    clearTimeout(timer);
  }
}

export async function geminiChat({
  apiKey,
  model = DEFAULT_COACH_GEMINI_MODELS[0],
  system,
  user,
  contents = null,
  tools = null,
  temperature = 0.15,
  maxTokens = 900,
  responseSchema = null,
  timeoutMs = GEMINI_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    return { status: 500, body: { error: 'GEMINI_API_KEY is not configured' } };
  }

  const resolvedContents = Array.isArray(contents) && contents.length
    ? contents
    : [{ role: 'user', parts: [{ text: String(user || '') }] }];
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  let attempt = await fetchGeminiOnce({
    url,
    apiKey,
    payload: buildGeminiBody({
      system,
      contents: resolvedContents,
      temperature,
      maxTokens,
      responseSchema,
      tools,
      includeThinking: true,
    }),
    timeoutMs,
    fetchImpl,
  });

  // Some Gemini models reject thinkingConfig with HTTP 400 — retry once cleanly without it.
  if (!attempt.error && attempt.res.status === 400) {
    const msg = parseGeminiError(400, attempt.rawText);
    if (/thinking/i.test(msg) || /unknown name/i.test(msg) || /invalid/i.test(msg)) {
      attempt = await fetchGeminiOnce({
        url,
        apiKey,
        payload: buildGeminiBody({
          system,
          contents: resolvedContents,
          temperature,
          maxTokens,
          responseSchema,
          tools,
          includeThinking: false,
        }),
        timeoutMs,
        fetchImpl,
      });
    }
  }

  if (attempt.error) return attempt.error;
  if (!attempt.res.ok) {
    return { status: attempt.res.status, body: { error: parseGeminiError(attempt.res.status, attempt.rawText) } };
  }

  try {
    const data = JSON.parse(attempt.rawText);
    const parsed = extractGeminiCandidate(data);
    const content = parsed.text.trim();
    if (!content && !parsed.toolCalls.length) {
      return { status: 502, body: { error: 'Gemini returned an empty response' } };
    }
    const out = {
      status: 200,
      content,
      usage: parsed.usage,
      finish_reason: parsed.finish_reason,
      model,
    };
    if (tools?.length) {
      out.toolCalls = parsed.toolCalls;
      out.parts = parsed.parts;
    }
    return out;
  } catch {
    return { status: 502, body: { error: 'Gemini returned invalid JSON' } };
  }
}

/**
 * Stream a Gemini response via `:streamGenerateContent?alt=sse`.
 * Calls `onDelta(chunkText)` for every non-thought text chunk and resolves to the final result object.
 */
export async function geminiStreamChat({
  apiKey,
  model = DEFAULT_COACH_GEMINI_MODELS[0],
  system,
  user,
  contents = null,
  temperature = 0.2,
  maxTokens = 1200,
  timeoutMs = GEMINI_STREAM_TIMEOUT_MS,
  fetchImpl = fetch,
  onDelta = null,
}) {
  if (!apiKey) {
    return { status: 500, body: { error: 'GEMINI_API_KEY is not configured' } };
  }

  const resolvedContents = Array.isArray(contents) && contents.length
    ? contents
    : [{ role: 'user', parts: [{ text: String(user || '') }] }];
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

  async function openStream(includeThinking) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
          accept: 'text/event-stream',
        },
        body: JSON.stringify(buildGeminiBody({
          system,
          contents: resolvedContents,
          temperature,
          maxTokens,
          responseSchema: null,
          tools: null,
          includeThinking,
        })),
      });
      return { res, timer };
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        return { error: { status: 504, body: { error: 'AI took too long. Please try again.' } } };
      }
      return { error: { status: 502, body: { error: err?.message || 'Gemini stream failed' } } };
    }
  }

  let opened = await openStream(true);
  if (!opened.error && opened.res.status === 400) {
    clearTimeout(opened.timer);
    const rawErr = await opened.res.text().catch(() => '');
    const msg = parseGeminiError(400, rawErr);
    if (/thinking/i.test(msg) || /unknown name/i.test(msg) || /invalid/i.test(msg)) {
      opened = await openStream(false);
    } else {
      return { status: 400, body: { error: msg } };
    }
  }

  if (opened.error) return opened.error;
  const { res, timer } = opened;
  if (!res.ok) {
    clearTimeout(timer);
    const rawErr = await res.text().catch(() => '');
    return { status: res.status, body: { error: parseGeminiError(res.status, rawErr) } };
  }

  // Fallback if mock/fetchImpl returns no body stream
  if (!res.body || typeof res.body.getReader !== 'function') {
    clearTimeout(timer);
    const rawText = await res.text();
    try {
      const data = JSON.parse(rawText);
      const parsed = extractGeminiCandidate(data);
      const content = parsed.text.trim();
      if (!content) return { status: 502, body: { error: 'Gemini returned an empty response' } };
      onDelta?.(content);
      return { status: 200, content, usage: parsed.usage, finish_reason: parsed.finish_reason, model };
    } catch {
      return { status: 502, body: { error: 'Gemini stream returned invalid payload' } };
    }
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let usage = { prompt_tokens: 0, completion_tokens: 0 };
  let finishReason = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const data = JSON.parse(payload);
          const parsed = extractGeminiCandidate(data);
          if (parsed.text) {
            fullText += parsed.text;
            onDelta?.(parsed.text);
          }
          if (parsed.usage.prompt_tokens || parsed.usage.completion_tokens) {
            usage = parsed.usage;
          }
          if (parsed.finish_reason) finishReason = parsed.finish_reason;
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  } catch (err) {
    if (fullText.trim()) {
      return { status: 200, content: fullText.trim(), usage, finish_reason: finishReason || 'stop', model };
    }
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      return { status: 504, body: { error: 'AI took too long. Please try again.' } };
    }
    return { status: 502, body: { error: err?.message || 'Gemini stream interrupted' } };
  } finally {
    clearTimeout(timer);
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  const content = fullText.trim();
  if (!content) return { status: 502, body: { error: 'Gemini returned an empty response' } };
  return { status: 200, content, usage, finish_reason: finishReason || 'stop', model };
}

/**
 * Create a resilient coach LLM runner:
 * 1) Callable directly `llm(opts)` for single-shot structured JSON or plain completion.
 * 2) `llm.withTools(opts)` for Gemini function-calling turns (returns `toolCalls` & `parts`).
 * 3) `llm.stream(opts)` for real-time SSE token streaming (falls back to SEA-LION cleanly).
 */
export function createCoachLlm({
  geminiApiKey = '',
  geminiModels = DEFAULT_COACH_GEMINI_MODELS,
  nextSealionKey = () => '',
  sealionModel = FAST_MODEL,
  fetchImpl = fetch,
} = {}) {
  const models = [...new Set((geminiModels || []).map((m) => String(m || '').trim()).filter(Boolean))];
  const key = String(geminiApiKey || '').trim();

  async function callSealion(opts) {
    const slKey = typeof nextSealionKey === 'function' ? nextSealionKey() : '';
    if (!slKey) return null;
    const slModel = sealionModel || FAST_MODEL;
    const res = await sealionChat({
      apiKey: slKey,
      model: slModel,
      system: opts.system,
      user: opts.user,
      temperature: Math.min(opts.temperature ?? 0.15, 0.2),
      maxTokens: opts.maxTokens ?? 900,
      timeoutMs: opts.timeoutMs ?? SEALION_FALLBACK_TIMEOUT_MS,
      fetchImpl,
    });
    if (res.status === 200) return { ...res, model: slModel };
    return res;
  }

  async function coachLlm(opts) {
    let lastError = null;
    if (key && models.length) {
      for (const model of models) {
        const res = await geminiChat({
          apiKey: key,
          model,
          system: opts.system,
          user: opts.user,
          contents: opts.contents || null,
          tools: opts.tools || null,
          temperature: opts.temperature ?? 0.15,
          maxTokens: opts.maxTokens ?? 900,
          responseSchema: opts.responseSchema || null,
          timeoutMs: opts.timeoutMs ?? GEMINI_TIMEOUT_MS,
          fetchImpl,
        });
        if (res.status === 200) return res;
        lastError = res;
        if (!RETRYABLE_HTTP.has(res.status)) break;
      }
    }

    const sl = await callSealion(opts);
    if (sl) return sl;
    return lastError || { status: 500, body: { error: 'No AI provider API key is configured' } };
  }

  coachLlm.supportsTools = Boolean(key && models.length);

  coachLlm.withTools = async function withTools(opts) {
    if (!key || !models.length) {
      return { status: 501, body: { error: 'Tool calling requires Gemini API key' } };
    }
    let lastError = null;
    for (const model of models) {
      const res = await geminiChat({
        apiKey: key,
        model,
        system: opts.system,
        contents: opts.contents,
        tools: opts.tools,
        temperature: opts.temperature ?? 0.2,
        maxTokens: opts.maxTokens ?? 1200,
        timeoutMs: opts.timeoutMs ?? GEMINI_TIMEOUT_MS,
        fetchImpl,
      });
      if (res.status === 200) return res;
      lastError = res;
      if (!RETRYABLE_HTTP.has(res.status)) break;
    }
    return lastError || { status: 503, body: { error: 'Gemini tool call failed' } };
  };

  coachLlm.stream = async function stream(opts) {
    let lastError = null;
    if (key && models.length) {
      for (const model of models) {
        let emittedAny = false;
        const res = await geminiStreamChat({
          apiKey: key,
          model,
          system: opts.system,
          user: opts.user,
          contents: opts.contents || null,
          temperature: opts.temperature ?? 0.2,
          maxTokens: opts.maxTokens ?? 1200,
          timeoutMs: opts.timeoutMs ?? GEMINI_STREAM_TIMEOUT_MS,
          fetchImpl,
          onDelta: (chunk) => {
            emittedAny = true;
            opts.onDelta?.(chunk);
          },
        });
        if (res.status === 200) return res;
        lastError = res;
        if (emittedAny || !RETRYABLE_HTTP.has(res.status)) break;
      }
    }

    // Fallback to SEA-LION non-streaming completion, emitting as one chunk.
    const sl = await callSealion(opts);
    if (sl?.status === 200 && sl.content) {
      opts.onDelta?.(sl.content);
      return sl;
    }
    return sl || lastError || { status: 500, body: { error: 'No AI provider API key is configured' } };
  };

  return coachLlm;
}
