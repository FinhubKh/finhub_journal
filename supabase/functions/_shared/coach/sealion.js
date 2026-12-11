/**
 * SEA-LION chat client (OpenAI-compatible). Shared by the Node advisor
 * (backend/api/ai-performance-handler.mjs) and the coach Edge Function.
 * Never throws: returns { status: 200, content, usage, finish_reason } or { status, body: { error } }.
 * `finish_reason` is the provider's ('stop', 'length' when the reply hit max_tokens, ...), null when it sent none.
 */

export const SEA_LION_BASE = 'https://api.sea-lion.ai/v1';
/** Prefer Gemma for latency: Qwen often hangs past gateway limits. */
export const FAST_MODEL = 'aisingapore/Gemma-SEA-LION-v4-27B-IT';
export const SEALION_TIMEOUT_MS = 55000;

/**
 * Every distinct key from the given values, in order. A value may hold several keys,
 * separated by commas, spaces or newlines (SEALION_API_KEYS); blanks and repeats are dropped.
 */
export function parseApiKeys(...values) {
  const keys = [];
  for (const value of values) {
    for (const key of String(value ?? '').split(/[\s,]+/)) {
      if (key && !keys.includes(key)) keys.push(key);
    }
  }
  return keys;
}

/**
 * Returns a function that hands out the keys in turn, starting at `start`, so calls
 * spread over the keys' rate limits. A failed job retries later and gets the next key.
 * With no keys it returns '', which sealionChat reports as "not configured".
 */
export function keyRotator(keys, start = Math.floor(Math.random() * Math.max(keys.length, 1))) {
  let i = start;
  return () => (keys.length ? keys[i++ % keys.length] : '');
}

export async function sealionChat({
  apiKey,
  model,
  system,
  user,
  temperature = 0.3,
  maxTokens = 900,
  timeoutMs = SEALION_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    return { status: 500, body: { error: 'SEA-LION API key is not configured' } };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  let rawText;
  try {
    res = await fetchImpl(`${SEA_LION_BASE}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        model: model || FAST_MODEL,
        temperature,
        max_tokens: maxTokens,
        // Qwen-SEA-LION defaults to long reasoning; turn it off for latency.
        chat_template_kwargs: { enable_thinking: false, thinking_mode: 'off' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    // Read the body before the timer is cleared: the timeout covers a stalled stream too.
    rawText = await res.text();
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { status: 504, body: { error: 'AI took too long. Please try again.' } };
    }
    return { status: 502, body: { error: err?.message || 'SEA-LION request failed' } };
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let message = `SEA-LION request failed (${res.status})`;
    try {
      const errBody = JSON.parse(rawText);
      message = errBody?.error?.message || errBody?.message || message;
    } catch {
      // keep default
    }
    return { status: 502, body: { error: message } };
  }

  let content = '';
  let usage = { prompt_tokens: 0, completion_tokens: 0 };
  let finishReason = null;
  try {
    const data = JSON.parse(rawText);
    const msg = data?.choices?.[0]?.message || {};
    finishReason = data?.choices?.[0]?.finish_reason || null;
    content = String(msg.content || '').trim();
    // Some SEA-LION responses put usable text only in reasoning_content.
    if (!content) content = String(msg.reasoning_content || '').trim();
    usage = {
      prompt_tokens: Number(data?.usage?.prompt_tokens) || 0,
      completion_tokens: Number(data?.usage?.completion_tokens) || 0,
    };
  } catch {
    content = rawText;
  }
  return { status: 200, content, usage, finish_reason: finishReason };
}
