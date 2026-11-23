import { useState } from 'react';
import { Button } from './Button';
import Modal from './Modal';

/**
 * Glass confirm dialog. `onConfirm` may be async; both buttons are disabled while it runs and
 * Escape / scrim clicks are ignored. tone 'danger' paints the confirm button red.
 * Without `onConfirm` it is a one-button notice whose button just closes it.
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
    } finally {
      setBusy(false);
    }
  }

  const footer = onConfirm ? (
    <>
      <Button onClick={close} disabled={busy}>{cancelLabel}</Button>
      <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={confirm} disabled={busy}>
        {busy ? busyLabel || confirmLabel : confirmLabel}
      </Button>
    </>
  ) : (
    <Button variant="primary" onClick={onClose}>{confirmLabel}</Button>
  );

  return (
    <Modal open={open} onClose={close} title={title} footer={footer}>
      <p className="v2-dim">{message}</p>
    </Modal>
  );
}
