/** Rules for what the chart allows while bar replay (including candle selection) is on. */

export function isReplayEngaged(phase) {
  return phase === 'select' || phase === 'active';
}

/** Wrap every handler so it does nothing while `isBlocked()` is true. Checked at call time. */
export function guardHandlers(handlers, isBlocked) {
  return Object.fromEntries(Object.entries(handlers).map(([name, fn]) => [
    name,
    (...args) => (isBlocked() ? undefined : fn(...args)),
  ]));
}

/** Footprint data only covers recent live bars, so replay shows candles. */
export function effectiveChartType(chartType, phase) {
  return chartType === 'footprint' && isReplayEngaged(phase) ? 'candle_solid' : chartType;
}

export const ESCAPE_LAYER_SELECTOR = '[role="menu"], [role="listbox"], [role="dialog"], [aria-modal="true"], dialog[open]';

/** True when a menu or dialog is on screen. Closed <dialog>s keep their content mounted. */
export function hasOpenEscapeLayer(doc = document) {
  return [...doc.querySelectorAll(ESCAPE_LAYER_SELECTOR)].some((el) => (
    !el.closest('dialog:not([open]), [hidden]') && (el.checkVisibility?.() ?? true)
  ));
}

/** Escape leaves replay only when no drawing, menu, picker or other layer is using it. */
export function shouldExitReplayOnEscape({
  drawing = false, menu = false, picker = false, note = false, dialog = false, fullscreen = false,
  handled = false, repeat = false,
} = {}) {
  return !(drawing || menu || picker || note || dialog || fullscreen || handled || repeat);
}
