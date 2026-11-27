import { useEffect, useMemo, useState } from 'react';
import { createDialogSlot } from '../lib/dialogs';

/**
 * State behind a dialog provider: `dialog` (the open request with its `id`, or null),
 * `close(result)` for the rendered dialog to call, and the stable `{ alert, confirm }` API
 * that goes into DialogContext.
 */
export function useDialogController() {
  const [dialog, setDialog] = useState(null);
  const [slot] = useState(() => createDialogSlot(setDialog));
  const api = useMemo(() => ({ alert: slot.alert, confirm: slot.confirm }), [slot]);
  // A caller awaiting confirm()/alert() must not hang when the provider goes away (e.g. leaving /v2).
  useEffect(() => () => slot.dismiss(), [slot]);
  return { dialog, close: slot.close, api };
}
