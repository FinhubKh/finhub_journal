/** What the share dialog says about the card, from its state. Pure, so it can be tested. */

export const NO_ACCOUNT_MESSAGE = 'Add a trading account to share this.';
export const LOAD_ERROR = "Couldn't load this card";
export const DRAW_ERROR = "Couldn't draw this card";

/**
 * Returns { message, retry, ready }.
 * message: what to show instead of the card, or null. retry: 'load' | 'draw' when Retry makes
 * sense (not when the user has no account), else null. ready: Copy, Download and Share may run.
 */
export function cardStatus({ needsAccount, accountId, loading, loadError, drawError, hasBlob }) {
  let message = null;
  let retry = null;
  if (needsAccount && !accountId) {
    message = NO_ACCOUNT_MESSAGE;
  } else if (loadError) {
    message = LOAD_ERROR;
    retry = 'load';
  } else if (drawError) {
    message = DRAW_ERROR;
    retry = 'draw';
  }
  return { message, retry, ready: Boolean(hasBlob) && !loading && !message };
}

/**
 * The rendered PNG, but only while it still matches the card on screen. `rendered` is
 * { blob, text, background }: the PNG with the exact text and background objects it was drawn from.
 * Compared by identity on every render, so the moment either one changes the PNG is gone, instead of
 * lingering (with Copy and Share enabled) until an effect clears it.
 */
export function currentRender(rendered, text, background) {
  if (!rendered || !text) return null;
  return rendered.text === text && rendered.background === background ? rendered.blob : null;
}
