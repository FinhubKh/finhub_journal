/**
 * CutLuy (KHQR payments) API client. Errors come back as `{ error, message }`; creates are limited to 60 a minute
 * per key, reads to 600. The API key is sent only in the Authorization header and never logged.
 */
export const DEFAULT_BASE_URL = 'https://cutluy.com';

export class CutluyError extends Error {
  constructor(status, code, message = '', retryAfter = null) {
    super(message || code);
    this.name = 'CutluyError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Seconds to wait from a Retry-After header (delta-seconds or an HTTP date); null when absent or unreadable. */
export function parseRetryAfter(value, nowMs = Date.now()) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return Math.max(1, Number(text));
  const at = Date.parse(text);
  if (Number.isNaN(at)) return null;
  return Math.max(1, Math.ceil((at - nowMs) / 1000));
}

export const toAmount = (cents) => Number((cents / 100).toFixed(2));

/** Exact to the cent; the tolerance only absorbs floating-point error. */
export const sameAmount = (apiAmount, cents) => Math.abs(Number(apiAmount) * 100 - cents) < 1e-6;

export function createCutluyClient({ apiKey, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch, timeoutMs = 10000 }) {
  async function request(method, path, body) {
    if (!apiKey) throw new CutluyError(0, 'not_configured', 'CUTLUY_API_KEY is not set');
    // The key goes in a header: never over plain HTTP.
    if (!String(baseUrl).startsWith('https://')) throw new CutluyError(0, 'not_configured', 'CUTLUY_BASE_URL must start with https://');
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new CutluyError(0, 'network', err?.message || String(err));
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const retryAfter = res.status === 429 ? parseRetryAfter(res.headers.get('Retry-After')) : null;
      throw new CutluyError(res.status, data?.error || `http_${res.status}`, data?.message || '', retryAfter);
    }
    return data;
  }

  return {
    createPayment: ({ amountCents, referenceId, idempotencyKey, metadata }) =>
      request('POST', '/v1/payments', {
        amount: toAmount(amountCents),
        reference_id: referenceId,
        idempotency_key: idempotencyKey,
        metadata,
      }),
    getPayment: (id) => request('GET', `/v1/payments/${encodeURIComponent(id)}`),
  };
}

/** The checkout route's answer for a CutLuy failure, and how loudly to log it. CutLuy's message never leaks. */
export function checkoutFailure(err) {
  const status = err?.status ?? 0;
  if (status === 429) return { status: 503, body: { error: 'busy', retry_after: err.retryAfter ?? 30 }, level: 'warn' };
  if (status === 402 || status === 401 || status === 403 || err?.code === 'not_configured') {
    return { status: 503, body: { error: 'payments_paused' }, level: 'error' };
  }
  return { status: 502, body: { error: 'provider_unreachable' }, level: 'warn' };
}
