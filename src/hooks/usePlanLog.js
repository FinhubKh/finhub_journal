import { useCallback, useMemo } from 'react';
import { toast } from 'react-toastify';
import { getCurrentBalance } from '../lib/compounding/calculations';
import { aggregateTradesByDate } from '../lib/compounding/calendarPnL';
import { PLAN_SHEET_ROWS, logDateError, logResultMessage } from '../lib/compounding/planSheet';
import { nextTradePreview } from '../lib/compounding/planView';
import { buildSpreadsheetRows } from '../lib/compounding/projection';

/**
 * The "Trading plan" sheet: rows (logged + projected), per-day totals, and the two actions.
 * logResult logs the next trade on `selectedLogDate` and toasts its PL; with no date picked it
 * toasts "Pick a date to log this trade" and sends nothing. setResult flips a logged trade between
 * win and loss. A failed request toasts instead of rejecting.
 */
export function usePlanLog({ config, trades, selectedLogDate, addTrade, updateTrade }) {
  const rows = useMemo(() => buildSpreadsheetRows(config, trades, PLAN_SHEET_ROWS), [config, trades]);
  const dayByDate = useMemo(() => aggregateTradesByDate(trades), [trades]);
  const currentBalance = getCurrentBalance(config, trades);

  const logResult = useCallback(async (result) => {
    const dateError = logDateError(selectedLogDate);
    if (dateError) {
      toast.error(dateError);
      return;
    }
    const preview = nextTradePreview(config, trades);
    try {
      await addTrade({ date: selectedLogDate, result });
      toast.success(logResultMessage(selectedLogDate, result, preview));
    } catch (e) {
      toast.error(e?.message || 'Failed to log trade');
    }
  }, [config, trades, selectedLogDate, addTrade]);

  const setResult = useCallback(async (tradeId, result) => {
    try {
      await updateTrade(tradeId, { result, useManualPL: false });
    } catch (e) {
      toast.error(e?.message || 'Failed to update trade');
    }
  }, [updateTrade]);

  return { rows, dayByDate, currentBalance, logResult, setResult };
}
