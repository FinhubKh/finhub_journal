/**
 * Rows for public.market_sync_status and error wording shared by both sync jobs.
 * market_sync_status is public-read, so error text never carries a secret.
 */

/** Hides `api_key=…` (FRED) wherever an error message repeats a request URL. */
export function redactSecrets(text) {
  return String(text).replace(/(api_key=)[^&\s)"']+/gi, '$1***');
}

/** A short, secret-free message for any thrown value. */
export function errorText(error) {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const text = redactSecrets(raw.trim() || 'Unknown error');
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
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
