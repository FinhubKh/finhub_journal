import { useState } from 'react';
import { Button } from './Button';
import Modal from './Modal';

/**
 * Glass confirm dialog. `onConfirm` may be async; both buttons are disabled while it runs and
 * Escape / scrim clicks are ignored. tone 'danger' paints the confirm button red.
 * Without `onConfirm` it is a one-button notice whose button just closes it.
 * The safe button (Cancel, or the notice's only button) gets the initial focus.
 * If `onConfirm` throws, the dialog stays open. Callers that handle their own errors (toast and
 * resolve) get a dialog that closes either way, which is fine for delete / reset.
 */
export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  busyLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  onConfirm,
  onClose,
}) {
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) onClose();
  };

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } catch (err) {
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  const footer = onConfirm ? (
    <>
      <Button onClick={close} disabled={busy} data-autofocus>{cancelLabel}</Button>
      <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={confirm} disabled={busy}>
        {busy ? busyLabel || confirmLabel : confirmLabel}
      </Button>
    </>
  ) : (
    <Button variant="primary" onClick={onClose} data-autofocus>{confirmLabel}</Button>
  );

  return (
    <Modal open={open} onClose={close} title={title} footer={footer}>
      <div className="v2-dim">{message}</div>
    </Modal>
  );
}
