import { useEffect, useRef, useState } from 'react';
import { fetchAllTrades } from '../api';
import { getUserDisplayName, getUserEmail } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { tradesCsvFilename, tradesToCsv } from '../lib/tradeExport';

/**
 * Profile settings shared by classic and v2: display name + trades CSV export.
 * `onNotice({ title, message })` shows "Nothing to export" / "Export failed" (classic: alert dialog).
 */
export function useProfileSettings({ onNotice } = {}) {
  const { setDisplayName } = useAuth();
  const [name, setName] = useState(() => getUserDisplayName());
  const [nameMsg, setNameMsg] = useState(null); // { text, type: 'success' | 'error' }
  const [savingName, setSavingName] = useState(false);
  const [exporting, setExporting] = useState(false);
  const clearTimer = useRef(null);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(clearTimer.current);
    };
  }, []);

  async function saveName() {
    const clean = name.trim();
    if (!clean) return;
    // A pending "Saved!" timer must not clear the outcome of this save; a cleared message also
    // lets a repeated "Saved!" be announced again.
    clearTimeout(clearTimer.current);
    setNameMsg(null);
    setSavingName(true);
    try {
      await setDisplayName(clean);
      setNameMsg({ text: 'Saved!', type: 'success' });
      clearTimeout(clearTimer.current);
      if (mountedRef.current) clearTimer.current = setTimeout(() => setNameMsg(null), 3000);
    } catch (e) {
      setNameMsg({ text: e.message, type: 'error' });
    } finally {
      setSavingName(false);
    }
  }

  async function exportTrades() {
    setExporting(true);
    try {
      const trades = await fetchAllTrades();
      if (trades.length === 0) {
        await onNotice?.({ title: 'Nothing to export', message: 'No trades to export yet.' });
        return;
      }
      const a = document.createElement('a');
      a.href = `data:text/csv;charset=utf-8,${encodeURIComponent(tradesToCsv(trades))}`;
      a.download = tradesCsvFilename();
      a.click();
    } catch (e) {
      await onNotice?.({ title: 'Export failed', message: e?.message || 'Could not export trades.' });
    } finally {
      setExporting(false);
    }
  }

  return { email: getUserEmail(), name, setName, nameMsg, savingName, saveName, exporting, exportTrades };
}
