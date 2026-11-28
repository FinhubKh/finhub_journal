/**
 * App-wide alert / confirm dialogs: request defaults, results and a one-at-a-time slot.
 * Classic (AppDialog) and v2 (V2DialogProvider) render the same requests.
 */

/** A notice with one button. Resolves undefined however it is closed. */
export function alertRequest({ title = 'Notice', message, confirmLabel = 'OK', tone } = {}) {
  return { type: 'alert', title, message, confirmLabel, tone };
}

/** A yes/no question. Resolves true (confirm) or false (cancel, Escape, backdrop). */
export function confirmRequest({
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
} = {}) {
  return { type: 'confirm', title, message, confirmLabel, cancelLabel, destructive };
}

/** Red styling: an alert with tone 'danger', or a destructive confirm. */
export function isDangerDialog(dialog) {
  return dialog?.tone === 'danger' || Boolean(dialog?.destructive);
}

/** Button labels, falling back when a caller passed an empty label. */
export function dialogLabels(dialog) {
  const isConfirm = dialog?.type === 'confirm';
  return {
    confirm: dialog?.confirmLabel || (isConfirm ? 'Confirm' : 'OK'),
    cancel: dialog?.cancelLabel || 'Cancel',
  };
}

/** Escape, backdrop and Cancel. */
export function dismissResult(type) {
  return type === 'confirm' ? false : undefined;
}

/** The main (confirm / OK) button. */
export function acceptResult(type) {
  return type === 'confirm' ? true : undefined;
}

/**
 * Holds at most one open dialog. `onChange(dialog | null)` runs whenever it opens or closes;
 * each opened dialog gets a new numeric `id`. Opening a dialog while another is still open
 * settles the earlier one as dismissed, so no caller is left waiting forever.
 */
export function createDialogSlot(onChange) {
  let pending = null;
  let seq = 0;

  function open(request) {
    return new Promise((resolve) => {
      if (pending) pending.resolve(dismissResult(pending.type));
      seq += 1;
      pending = { resolve, type: request.type };
      onChange({ ...request, id: seq });
    });
  }

  function close(result) {
    const current = pending;
    pending = null;
    onChange(null);
    if (current) current.resolve(current.type === 'confirm' ? result === true : undefined);
  }

  /** Settle a pending dialog as dismissed without re-rendering (the provider is unmounting). */
  function dismiss() {
    const current = pending;
    pending = null;
    if (current) current.resolve(dismissResult(current.type));
  }

  return {
    alert: (options) => open(alertRequest(options)),
    confirm: (options) => open(confirmRequest(options)),
    close,
    dismiss,
  };
}
