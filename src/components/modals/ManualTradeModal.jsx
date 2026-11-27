import { useEffect } from 'react';
import { MAX_IMAGES } from '../../api/tradeImages';
import { useManualTradeForm } from '../../hooks/useManualTradeForm';
import { MANUAL_RESULT_OPTIONS } from '../../lib/manualTrade';
import { SCREENSHOT_LABEL_OPTIONS, TRADE_SESSION_OPTIONS } from '../../lib/tradeDetail';
import CustomDropdown from '../common/CustomDropdown';
import {
  btnGhost, btnPrimary, card, input, label, msgError,
} from '../../lib/ui';

export default function ManualTradeModal({ isOpen, onClose }) {
  const {
    date, setDate, result, setResult, rValue, setRValue, pnl, setPnl, session, setSession,
    notes, setNotes, accountId, setAccountId, pendingFiles, setPendingLabel, saving, error,
    pnlLabel, pnlPlaceholder, accountOptions, addFiles, removePending, handleSave,
  } = useManualTradeForm({ isOpen, onClose });

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    function onKey(e) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center bg-zinc-900/40 p-4 backdrop-blur-[2px] sm:items-center"
      role="presentation"
      onClick={() => { if (!saving) onClose(); }}
    >
      <div
        className={`${card} max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-xl`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-trade-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 px-5 py-4">
          <div>
            <h2 id="manual-trade-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Log manual trade</h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Screenshots only work on manual trades (not MetaTrader sync).</p>
          </div>
          <button className={btnGhost} type="button" disabled={saving} onClick={onClose}>Close</button>
        </div>

        <form className="space-y-4 px-5 py-4" onSubmit={handleSave}>
          {error && <p className={msgError}>{error}</p>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="manual-date">Date</label>
              <input id="manual-date" className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div>
              <label className={label}>Result</label>
              <CustomDropdown
                className="w-full"
                menuClassName="w-full"
                value={result}
                onChange={setResult}
                options={MANUAL_RESULT_OPTIONS}
              />
            </div>
            <div>
              <label className={label} htmlFor="manual-r">R Value</label>
              <input id="manual-r" className={input} type="number" step="0.1" value={rValue} onChange={(e) => setRValue(e.target.value)} placeholder="0.0" />
            </div>
            <div>
              <label className={label} htmlFor="manual-pnl">{pnlLabel}</label>
              <input id="manual-pnl" className={input} type="number" step="0.01" value={pnl} onChange={(e) => setPnl(e.target.value)} placeholder={pnlPlaceholder} />
            </div>
            <div>
              <label className={label}>Session</label>
              <CustomDropdown
                className="w-full"
                menuClassName="w-full"
                value={session}
                onChange={setSession}
                options={TRADE_SESSION_OPTIONS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={label}>Account</label>
              <CustomDropdown
                className="w-full"
                menuClassName="w-full"
                value={accountId}
                onChange={setAccountId}
                options={accountOptions}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={label} htmlFor="manual-notes">Notes / setup reasoning</label>
              <textarea
                id="manual-notes"
                className={`${input} resize-none`}
                rows="3"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Why this entry? What did you see?"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 p-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Screenshots ({pendingFiles.length}/{MAX_IMAGES})
            </div>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              disabled={saving || pendingFiles.length >= MAX_IMAGES}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            {pendingFiles.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {pendingFiles.map((item) => (
                  <div key={item.id} className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <img src={item.preview} alt="" className="aspect-[4/3] w-full object-cover" />
                    <div className="space-y-1 p-1.5">
                      <CustomDropdown
                        className="w-full"
                        menuClassName="w-28"
                        value={item.label}
                        onChange={(v) => setPendingLabel(item.id, v)}
                        options={SCREENSHOT_LABEL_OPTIONS}
                      />
                      <button
                        type="button"
                        className="w-full rounded-md text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        onClick={() => removePending(item.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-100 dark:border-zinc-800 pt-4">
            <button className={btnGhost} type="button" disabled={saving} onClick={onClose}>Cancel</button>
            <button className={btnPrimary} type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save trade'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
