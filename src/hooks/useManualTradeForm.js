import { useEffect, useRef, useState } from 'react';
import { insertTrade } from '../api';
import { MAX_IMAGES, uploadTradeImage, validateTradeImageFile } from '../api/tradeImages';
import { useAppData } from '../context/AppDataContext';
import { useDialog } from '../context/DialogContext';
import {
  MANUAL_TRADE_COPY,
  accountOptions as toAccountOptions,
  addPendingScreenshots,
  buildManualTrade,
  manualPnlField,
  manualTradeDefaults,
  resolveManualAccount,
  screenshotFailedMessage,
} from '../lib/manualTrade';

function revokePreviews(items) {
  items.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
}

/**
 * "Log manual trade" form. Resets each time it opens. On save it inserts the trade, uploads the
 * pending screenshots, refreshes and closes. A failure before the trade exists shows the inline
 * error plus an "Error" alert; a screenshot failure after it exists closes the form and alerts
 * (pressing Save again used to create a duplicate trade).
 */
export function useManualTradeForm({ isOpen, onClose }) {
  const { tradingAccounts, activeAccount, refreshTrades } = useAppData();
  const { alert } = useDialog();

  const [date, setDate] = useState(() => manualTradeDefaults().date);
  const [result, setResult] = useState('win');
  const [rValue, setRValue] = useState('');
  const [pnl, setPnl] = useState('');
  const [session, setSession] = useState('');
  const [notes, setNotes] = useState('');
  const [accountId, setAccountId] = useState('');
  const [pendingFiles, setPendingFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const pendingRef = useRef(pendingFiles);
  pendingRef.current = pendingFiles;

  // Release preview URLs if the form goes away with images still pending (sign out, leaving /v2).
  useEffect(() => () => revokePreviews(pendingRef.current), []);

  useEffect(() => {
    if (!isOpen) return;
    const d = manualTradeDefaults({ activeAccount, tradingAccounts });
    setDate(d.date);
    setResult(d.result);
    setRValue(d.rValue);
    setPnl(d.pnl);
    setSession(d.session);
    setNotes(d.notes);
    setAccountId(d.accountId);
    revokePreviews(pendingRef.current); // previews left over from a cancelled form
    setPendingFiles([]);
    setError(null);
    setSaving(false);
  }, [isOpen, activeAccount, tradingAccounts]);

  const selectedAccount = resolveManualAccount(tradingAccounts, accountId, activeAccount);
  const pnlField = manualPnlField(selectedAccount?.pnl_denomination);

  function addFiles(fileList) {
    const { pending, error: fileError } = addPendingScreenshots(pendingFiles, fileList, {
      max: MAX_IMAGES,
      validate: validateTradeImageFile,
      createId: () => crypto.randomUUID(),
      createPreview: (file) => URL.createObjectURL(file),
    });
    if (fileError) setError(fileError);
    setPendingFiles(pending);
  }

  function removePending(id) {
    setPendingFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((p) => p.id !== id);
    });
  }

  function setPendingLabel(id, label) {
    setPendingFiles((prev) => prev.map((p) => (p.id === id ? { ...p, label } : p)));
  }

  async function handleSave(e) {
    e.preventDefault();
    setError(null);

    const account = resolveManualAccount(tradingAccounts, accountId, activeAccount);
    if (!account) {
      setError(MANUAL_TRADE_COPY.noAccount);
      return;
    }

    setSaving(true);
    let tradeId = null;
    try {
      const rows = await insertTrade(buildManualTrade({ date, result, rValue, pnl, notes, session }, account));
      const trade = Array.isArray(rows) ? rows[0] : rows;
      if (!trade?.id) throw new Error(MANUAL_TRADE_COPY.notCreated);
      tradeId = trade.id;

      for (const item of pendingFiles) {
        await uploadTradeImage(trade.id, item.file, item.label);
      }

      revokePreviews(pendingFiles);
      await refreshTrades();
      onClose();
    } catch (err) {
      const message = err.message || MANUAL_TRADE_COPY.saveFailed;
      if (tradeId) {
        revokePreviews(pendingFiles);
        await refreshTrades();
        onClose();
        await alert({ title: MANUAL_TRADE_COPY.screenshotFailedTitle, message: screenshotFailedMessage(message) });
      } else {
        setError(message);
        await alert({ title: 'Error', message });
      }
    } finally {
      setSaving(false);
    }
  }

  return {
    date, setDate,
    result, setResult,
    rValue, setRValue,
    pnl, setPnl,
    session, setSession,
    notes, setNotes,
    accountId, setAccountId,
    pendingFiles, addFiles, removePending, setPendingLabel,
    saving, error,
    pnlLabel: pnlField.label,
    pnlPlaceholder: pnlField.placeholder,
    accountOptions: toAccountOptions(tradingAccounts),
    tradingAccounts,
    maxImages: MAX_IMAGES,
    handleSave,
  };
}
