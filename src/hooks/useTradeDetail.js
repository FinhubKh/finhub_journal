import { useEffect, useState } from 'react';
import { deleteTrade, updateTradeAnnotation } from '../api';
import { useAppData } from '../context/AppDataContext';
import { useDialog } from '../context/DialogContext';
import { DELETE_TRADE_PROMPT, annotationDraft, annotationPayload } from '../lib/tradeDetail';

/**
 * Journal entry (session, R, notes) and delete for the trade in the detail modal.
 * The form resets whenever `trade` changes. `onDeleted` runs right after a successful delete
 * (the modal closes there), before the trade list refreshes.
 */
export function useTradeDetail(trade, { onDeleted, onSaved } = {}) {
  const { refreshTrades } = useAppData();
  const { alert, confirm } = useDialog();
  const [session, setSession] = useState('');
  const [rVal, setRVal] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [annMsg, setAnnMsg] = useState(null);

  useEffect(() => {
    if (!trade) return;
    const draft = annotationDraft(trade);
    setSession(draft.session);
    setRVal(draft.rVal);
    setNotes(draft.notes);
    setAnnMsg(null);
  }, [trade]);

  async function saveAnnotation() {
    if (!trade) return;
    setSaving(true);
    setAnnMsg(null);
    try {
      const payload = annotationPayload({ session, rVal, notes });
      await updateTradeAnnotation(trade.id, payload);
      onSaved?.(trade.id, payload);
      setAnnMsg({ text: 'Saved!', type: 'success' });
      await refreshTrades();
    } catch {
      setAnnMsg({ text: 'Could not save.', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!trade) return;
    const ok = await confirm(DELETE_TRADE_PROMPT);
    if (!ok) return;
    try {
      await deleteTrade(trade.id);
      onDeleted?.();
      await refreshTrades();
    } catch {
      await alert({ title: 'Error', message: 'Could not delete trade.' });
    }
  }

  return { session, setSession, rVal, setRVal, notes, setNotes, saving, annMsg, saveAnnotation, handleDelete };
}
