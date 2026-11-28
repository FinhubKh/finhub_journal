import { useEffect } from 'react';
import { useDialog } from '../../context/DialogContext';
import { useStepForm } from '../../hooks/useStepForm';
import { btnGhost, btnPrimary, card, input } from '../../lib/ui';

export default function ChecklistStepModal({ isOpen, onClose, step = null }) {
  const { alert } = useDialog();
  const form = useStepForm({ isOpen, step, onClose, onError: (dialog) => alert(dialog) });
  const { isEdit, section, setSection, title, setTitle, saving } = form;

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
      className="fixed inset-0 z-[200] flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={() => { if (!saving) onClose(); }}
    >
      <div
        className={`${card} w-full max-w-sm shadow-xl`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checklist-step-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <h2 id="checklist-step-title" className="text-base font-semibold text-zinc-900">
            {isEdit ? 'Edit Checklist Step' : 'Add Checklist Step'}
          </h2>
          <button className={btnGhost} type="button" disabled={saving} onClick={onClose}>Close</button>
        </div>

        <form className="space-y-4 px-5 py-4" onSubmit={form.save}>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-zinc-700" htmlFor="step-section">
              Section (e.g. HTF Context)
            </label>
            <input
              id="step-section"
              className={input}
              type="text"
              placeholder="Section name"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              autoFocus
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-zinc-700" htmlFor="step-title">
              Step Title
            </label>
            <input
              id="step-title"
              className={input}
              type="text"
              placeholder="e.g. Check Daily Bias"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="mt-2 flex justify-end gap-2 border-t border-zinc-100 pt-4">
            <button className={btnGhost} type="button" disabled={saving} onClick={onClose}>Cancel</button>
            <button className={btnPrimary} type="submit" disabled={saving}>
              {saving ? (isEdit ? 'Saving...' : 'Adding...') : (isEdit ? 'Save changes' : 'Add Step')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
