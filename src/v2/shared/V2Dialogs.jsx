import { useId } from 'react';
import { LuTriangleAlert } from 'react-icons/lu';
import { DialogContext } from '../../context/DialogContext';
import { useDialogController } from '../../hooks/useDialogController';
import { acceptResult, dialogLabels, dismissResult, isDangerDialog } from '../../lib/dialogs';
import { Button } from '../ui/Button';
import Modal from '../ui/Modal';
import './dialogs.css';

/** One alert / confirm. Escape, the scrim and the close button dismiss it. */
function GlassDialog({ dialog, onClose }) {
  const messageId = useId();
  if (!dialog) return null;

  const isConfirm = dialog.type === 'confirm';
  const danger = isDangerDialog(dialog);
  const labels = dialogLabels(dialog);
  const dismiss = () => onClose(dismissResult(dialog.type));
  const accept = () => onClose(acceptResult(dialog.type));

  return (
    <Modal
      open
      onClose={dismiss}
      title={dialog.title}
      role="alertdialog"
      describedBy={messageId}
      className="dlg"
      footer={(
        <>
          {isConfirm ? <Button onClick={dismiss} data-autofocus>{labels.cancel}</Button> : null}
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={accept}
            data-autofocus={isConfirm ? undefined : true}
          >
            {labels.confirm}
          </Button>
        </>
      )}
    >
      <div className="dlg-body">
        {danger ? (
          <span className="dlg-icon" aria-hidden="true">
            <LuTriangleAlert />
          </span>
        ) : null}
        <div id={messageId} className="dlg-msg">{dialog.message}</div>
      </div>
    </Modal>
  );
}

/**
 * Same `{ alert, confirm }` API as the classic DialogProvider, rendered as a glass dialog.
 * Mounted inside V2Root (within V2PortalContext), so every useDialog() call under /v2, including
 * from classic components embedded in v2 pages, uses it.
 */
export function V2DialogProvider({ children }) {
  const { dialog, close, api } = useDialogController();
  return (
    <DialogContext.Provider value={api}>
      {children}
      {/* Keyed by dialog id: a dialog that replaces another gets its own focus handling. */}
      <GlassDialog key={dialog?.id ?? 0} dialog={dialog} onClose={close} />
    </DialogContext.Provider>
  );
}
