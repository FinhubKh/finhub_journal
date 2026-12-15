/**
 * Multi-provider LLM client for FinHubKH AI Advisor.
 * Uses Gemini (with native JSON Schema enforcement + low temperature for high numerical/multilingual
 * consistency) when GEMINI_API_KEY is configured, and falls back seamlessly to SEA-LION.
 * Never throws: returns { status: 200, content, usage, finish_reason, model } or { status, body: { error } }.
 */
import { FAST_MODEL, sealionChat } from './sealion.js';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_COACH_GEMINI_MODELS = Object.freeze([
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
]);
export const GEMINI_TIMEOUT_MS = 25_000;
export const SEALION_FALLBACK_TIMEOUT_MS = 30_000;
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

export async function geminiChat({
  apiKey,
  model = DEFAULT_COACH_GEMINI_MODELS[0],
  system,
  user,
  temperature = 0.15,
  maxTokens = 900,
  responseSchema = null,
  timeoutMs = GEMINI_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    return { status: 500, body: { error: 'GEMINI_API_KEY is not configured' } };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const generationConfig = {
    temperature,
    maxOutputTokens: maxTokens,
    thinkingConfig: { thinkingLevel: 'low' },
  };
  if (responseSchema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = responseSchema;
  }

  let res;
  let rawText;
  try {
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
    res = await fetchImpl(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: String(system || '') }] },
        contents: [{ role: 'user', parts: [{ text: String(user || '') }] }],
        generationConfig,
      }),
    });
    rawText = await res.text();
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      return { status: 504, body: { error: 'AI took too long. Please try again.' } };
    }
    return { status: 502, body: { error: err?.message || 'Gemini request failed' } };
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let message = `Gemini request failed (${res.status})`;
    try {
      const errBody = JSON.parse(rawText);
      message = errBody?.error?.message || message;
    } catch {
      // keep default
    }
    return { status: res.status, body: { error: message } };
  }

  try {
    const data = JSON.parse(rawText);
    const cand = data?.candidates?.[0] || {};
    const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    const content = parts
      .filter((p) => !p?.thought && typeof p?.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    if (!content) {
      return { status: 502, body: { error: 'Gemini returned an empty response' } };
    }
    const usage = {
      prompt_tokens: Number(data?.usageMetadata?.promptTokenCount) || 0,
      completion_tokens: Number(data?.usageMetadata?.candidatesTokenCount) || 0,
    };
    return {
      status: 200,
      content,
      usage,
      finish_reason: mapFinishReason(cand.finishReason),
      model,
    };
  } catch {
    return { status: 502, body: { error: 'Gemini returned invalid JSON' } };
  }
}

/**
 * Create a resilient coach LLM runner:
 * 1) Tries Gemini models in order (structured JSON + low variance) when GEMINI_API_KEY is present.
 * 2) Falls back cleanly to SEA-LION if Gemini is unavailable or rate-limited.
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

  return async function coachLlm(opts) {
    let lastError = null;
    if (key && models.length) {
      for (const model of models) {
        const res = await geminiChat({
          apiKey: key,
          model,
          system: opts.system,
          user: opts.user,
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

    const slKey = typeof nextSealionKey === 'function' ? nextSealionKey() : '';
    if (slKey) {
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

    return lastError || { status: 500, body: { error: 'No AI provider API key is configured' } };
  };
}
