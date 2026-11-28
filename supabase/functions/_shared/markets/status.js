/**
 * Rows for public.market_sync_status and error wording shared by both sync jobs.
 * market_sync_status is public-read, so error text never carries a secret.
 */

/** Hides `api_key=…` (FRED) and Google API keys wherever an error message repeats them. */
export function redactSecrets(text) {
  return String(text)
    .replace(/((?:api_key|key)=)[^&\s)"']+/gi, '$1***')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza***')
    .replace(/AQ\.[0-9A-Za-z_-]{10,}/g, 'AQ.***');
}

/** A short, secret-free message for any thrown value. */
export function errorText(error) {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const text = redactSecrets(raw.trim() || 'Unknown error');
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

/** Text from a response body for an error message: no URLs, no keys, short. */
function cleanDetail(text) {
  const clean = redactSecrets(String(text)).replace(/https?:\/\/\S+/gi, '<url>').replace(/\s+/g, ' ').trim();
  return clean.length > 200 ? `${clean.slice(0, 197)}...` : clean;
}

/**
 * A failed request to a data provider, reworded without the request URL (FRED's carries the
 * API key): "FRED request failed for UNRATE (HTTP 400: <provider message>)" for HTTP errors
 * (edge.ts sets `status` and `detail`), "(TypeError)" / "(TimeoutError)" for network errors.
 * The error's own message is never used; errorText's redaction stays as a second layer.
 */
export function requestError(provider, id, error) {
  let kind;
  if (Number.isInteger(error?.status)) {
    const detail = typeof error.detail === 'string' && error.detail.trim() ? cleanDetail(error.detail) : '';
    kind = detail ? `HTTP ${error.status}: ${detail}` : `HTTP ${error.status}`;
  } else {
    const name = typeof error?.name === 'string' ? error.name : '';
    kind = name && name !== 'Error' ? name : 'network error';
  }
  return new Error(`${provider} request failed for ${id} (${kind})`);
}

/** A successful run; `warning` keeps partial failures visible (macro: series that failed). */
export function successPatch(at, warning = null) {
  return {
    last_success_at: at.toISOString(),
    last_error: warning,
    last_error_at: warning ? at.toISOString() : null,
  };
}

/** A failed run: last_success_at is left as it was. */
export function failurePatch(message, at) {
  return { last_error: message, last_error_at: at.toISOString() };
}
