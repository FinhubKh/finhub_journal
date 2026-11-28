import { useState } from 'react';
import { LuCheck, LuPencil, LuTrash2 } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { useChecklist } from '../../../hooks/useChecklist';
import { deleteStepPrompt } from '../../../lib/checklistView';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import { IconButton } from '../../ui/IconButton';
import StepModal from './StepModal';

export default function ChecklistPanel() {
  const list = useChecklist({ onError: (message) => toast.error(message) });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const prompt = deleting ? deleteStepPrompt(deleting) : null;

  return (
    <section className="v2-glass ck-list" aria-label="Pre-trade checklist">
      <header className="ck-list__head">
        <div>
          <h3 className="ck-list__title">Pre-trade checklist</h3>
          <p className="v2-dim">Complete before every session.</p>
        </div>
        <span className="ck-count num">
          <span className="sr-only">{`${list.done} of ${list.total} done`}</span>
          <span aria-hidden="true">{list.done}<span>/{list.total}</span></span>
        </span>
      </header>

      <div
        className="ck-bar"
        role="progressbar"
        aria-label="Checklist progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={list.pct}
        aria-valuetext={`${list.done} of ${list.total} steps`}
      >
        <span style={{ width: `${list.pct}%` }} />
      </div>

      {/* The live region stays mounted so screen readers announce the banner when it appears. */}
      <div role="status">
        {list.complete ? (
          <div className="ck-done">
            <strong>Checklist complete</strong>
            <span>You are cleared to execute — log the trade after entry.</span>
          </div>
        ) : null}
      </div>

      <div className="ck-steps">
        {list.total === 0 ? (
          <p className="v2-empty">No steps configured. Use “Add step” to create checklist items.</p>
        ) : list.sections.map(([name, steps]) => (
          <div key={name} className="ck-section">
            <p className="ck-section__name">{name}</p>
            <ul className="ck-items">
              {steps.map((step) => {
                const checked = list.isChecked(step.id);
                const busy = list.busyId === step.id;
                return (
                  <li key={step.id} className="ck-item" data-checked={checked || undefined}>
                    <button
                      type="button"
                      className="ck-toggle"
                      aria-pressed={checked}
                      disabled={busy}
                      onClick={() => list.toggle(step.id)}
                    >
                      <span className="ck-box" aria-hidden="true">{checked ? <LuCheck /> : null}</span>
                      <span className="ck-toggle__text">{step.title}</span>
                    </button>
                    <span className="ck-item__actions">
                      <IconButton label={`Edit ${step.title}`} disabled={busy} onClick={() => setEditing(step)}>
                        <LuPencil aria-hidden="true" />
                      </IconButton>
                      <IconButton label={`Delete ${step.title}`} className="ck-danger" disabled={busy} onClick={() => setDeleting(step)}>
                        <LuTrash2 aria-hidden="true" />
                      </IconButton>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {list.total > 0 ? (
        <footer className="ck-list__foot">
          <Button variant="ghost" onClick={list.reset}>Reset</Button>
        </footer>
      ) : null}

      <StepModal open={Boolean(editing)} step={editing} onClose={() => setEditing(null)} />

      <ConfirmModal
        open={Boolean(prompt)}
        title={prompt?.title}
        message={prompt?.message}
        confirmLabel={prompt?.confirmLabel}
        busyLabel="Deleting…"
        tone="danger"
        onConfirm={async () => {
          await list.remove(deleting);
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}
