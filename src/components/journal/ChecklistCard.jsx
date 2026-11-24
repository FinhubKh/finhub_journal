import { useState } from 'react';
import { useDialog } from '../../context/DialogContext';
import { useChecklist } from '../../hooks/useChecklist';
import { deleteStepPrompt } from '../../lib/checklistView';
import ChecklistStepModal from '../modals/ChecklistStepModal';
import { btnGhost, card, cardBody, cardHd, cardTitle } from '../../lib/ui';

function IconEdit() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M11.5 2.5l2 2L5 13H3v-2l8.5-8.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.5 8.5h5L11 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ChecklistCard() {
  const { alert, confirm } = useDialog();
  const list = useChecklist({ onError: (message) => alert({ title: 'Error', message }) });
  const { sections, total, done, pct, complete, busyId } = list;
  const [editingStep, setEditingStep] = useState(null);

  function handleKey(e, id) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); list.toggle(id); }
  }

  async function handleDelete(step) {
    const ok = await confirm({ ...deleteStepPrompt(step), destructive: true });
    if (!ok) return;
    await list.remove(step);
  }

  return (
    <div className={`${card} flex min-h-0 flex-1 flex-col overflow-hidden`}>
      <div className={cardHd}>
        <div>
          <h2 className={cardTitle}>Pre-trade checklist</h2>
          <p className="mt-0.5 text-xs text-zinc-500">Complete before every session.</p>
        </div>
        <span className="text-sm font-bold text-violet-600">{done}<span className="text-zinc-400">/{total}</span></span>
      </div>

      <div className={`${cardBody} shrink-0 border-b border-zinc-100 pt-0`}>
        <div className="h-2 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-valuenow={done} aria-valuemin="0" aria-valuemax={total}>
          <div className="h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {complete && (
        <div className="shrink-0 border-b border-violet-200 bg-violet-600 px-4 py-3 text-white md:px-5">
          <p className="text-sm font-semibold">Checklist complete</p>
          <p className="text-xs text-violet-100">You are cleared to execute — log the trade after entry.</p>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-5">
        {total === 0 ? (
          <p className="py-8 text-center text-sm text-zinc-400">
            No steps configured.<br />Click "+ Add Step" to create checklist items.
          </p>
        ) : (
          <div className="space-y-4">
            {sections.map(([name, steps]) => (
              <div key={name}>
                <div className="mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{name}</span>
                </div>
                <ul className="space-y-1.5">
                  {steps.map((step) => {
                    const isChecked = list.isChecked(step.id);
                    const busy = busyId === step.id;
                    return (
                      <li key={step.id} className="group">
                        <div
                          className={`flex w-full items-start gap-2 rounded-xl border px-3 py-2.5 transition ${
                            isChecked
                              ? 'border-emerald-300/40 bg-emerald-500/10 dark:border-emerald-500/30 dark:bg-emerald-950/30'
                              : 'border-zinc-200/80 bg-zinc-50/50 dark:border-zinc-800 dark:bg-zinc-900/60 hover:border-zinc-300 dark:hover:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800'
                          }`}
                        >
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-start gap-3 text-left"
                            aria-pressed={isChecked}
                            disabled={busy}
                            onClick={() => list.toggle(step.id)}
                            onKeyDown={(e) => handleKey(e, step.id)}
                          >
                            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${
                              isChecked ? 'border-emerald-500 bg-emerald-500' : 'border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800'
                            }`}>
                              {isChecked && (
                                <svg width="10" height="8" viewBox="0 0 10 8" fill="none" aria-hidden="true">
                                  <path d="M1 4L3.8 7L9 1" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              )}
                            </span>
                            <span className={`min-w-0 flex-1 text-sm leading-snug ${isChecked ? 'text-zinc-400 line-through' : 'text-zinc-800 dark:text-zinc-200'}`}>
                              {step.title}
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100">
                            <button
                              type="button"
                              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-violet-600"
                              title="Edit step"
                              aria-label="Edit step"
                              disabled={busy}
                              onClick={() => setEditingStep(step)}
                            >
                              <IconEdit />
                            </button>
                            <button
                              type="button"
                              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600"
                              title="Delete step"
                              aria-label="Delete step"
                              disabled={busy}
                              onClick={() => handleDelete(step)}
                            >
                              <IconTrash />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {total > 0 && (
        <div className="flex shrink-0 justify-end border-t border-zinc-100 px-4 py-3 md:px-5">
          <button className={btnGhost} type="button" onClick={list.reset}>Reset</button>
        </div>
      )}

      <ChecklistStepModal
        isOpen={Boolean(editingStep)}
        step={editingStep}
        onClose={() => setEditingStep(null)}
      />
    </div>
  );
}
