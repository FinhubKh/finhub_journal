import { useEffect, useState } from 'react';
import { deleteDailyPnl, upsertDailyPnl } from '../api';
import { dailyPnlInitial, dailyPnlPlaceholder, dayEditorLabel, validateDailyPnl } from '../lib/dailyPnl';
import { fromDisplayPnl, normalizePnlDenomination, pnlFieldLabel } from '../lib/format';

/**
 * Manual PnL / trade-count override for one calendar day. Save upserts it and Reset deletes it;
 * both await onSaved() and then call onClose(). Errors show inline (`error`).
 */
export function useDailyPnlForm({ date, tradesSum, tradeCount = 0, override, denomination = 'usd', onClose, onSaved }) {
  const [pnlInput, setPnlInput] = useState('');
  const [countInput, setCountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const hasOverride = Boolean(override);
  const denom = normalizePnlDenomination(denomination);

  useEffect(() => {
    const initial = dailyPnlInitial({ tradesSum, tradeCount, override, denomination: denom });
    setPnlInput(initial.pnl);
    setCountInput(initial.count);
    setNotes(initial.notes);
    setError('');
  }, [date, override, tradesSum, tradeCount, denom]);

  async function handleSave(e) {
    e.preventDefault();
    const checked = validateDailyPnl({ pnl: pnlInput, count: countInput });
    if (checked.error) {
      setError(checked.error);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await upsertDailyPnl({
        date,
        pnl_usd: fromDisplayPnl(checked.pnl, denom),
        trade_count: checked.tradeCount,
        notes,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save daily entry.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (!hasOverride) return;
    setBusy(true);
    setError('');
    try {
      await deleteDailyPnl(date);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Could not reset daily entry.');
    } finally {
      setBusy(false);
    }
  }

  return {
    pnlInput, setPnlInput,
    countInput, setCountInput,
    notes, setNotes,
    busy, error,
    hasOverride,
    syncedCount: tradeCount,
    denom,
    pnlFieldLabel: pnlFieldLabel(denom),
    pnlPlaceholder: dailyPnlPlaceholder(denom),
    dayLabel: dayEditorLabel(date),
    handleSave,
    handleReset,
  };
}
