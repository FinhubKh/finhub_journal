import { useState } from 'react';
import { LuPencil, LuTrash2 } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { useChecklist } from '../../../hooks/useChecklist';
import { deleteStepPrompt } from '../../../lib/checklistView';
import ConfirmModal from '../../ui/ConfirmModal';
import { IconButton } from '../../ui/IconButton';
import StepModal from './StepModal';

function progressBar(pct) {
  const filled = Math.round(pct / 10);
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
}

export default function ChecklistPanel() {
  const list = useChecklist({ onError: (message) => toast.error(message) });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const prompt = deleting ? deleteStepPrompt(deleting) : null;

  return (
    <section className="ck-term" aria-label="Pre-trade checklist">
      <header className="ck-term__chrome">
        <span className="ck-term__dots" aria-hidden="true">
          <i /><i /><i />
        </span>
        <span className="ck-term__title">finhub — checklist</span>
        <span className="ck-term__count num" aria-label={`${list.done} of ${list.total} done`}>
          {list.done}/{list.total}
        </span>
      </header>

      <div className="ck-term__body">
        <p className="ck-term__line ck-term__line--prompt">
          <span className="ck-term__ps1">trader@finhub</span>
          <span className="ck-term__sep">:</span>
          <span className="ck-term__cwd">~/session</span>
          <span className="ck-term__sep">$</span>
          <span> checklist --pre-trade</span>
        </p>

        <div
          className="ck-term__line ck-term__progress"
          role="progressbar"
          aria-label="Checklist progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={list.pct}
          aria-valuetext={`${list.done} of ${list.total} steps`}
        >
          <span aria-hidden="true">[{progressBar(list.pct)}] {list.pct}%</span>
        </div>

        <div role="status">
          {list.complete ? (
            <p className="ck-term__line ck-term__ok">
              <span aria-hidden="true">✓ </span>
              cleared to execute — log the trade after entry
            </p>
          ) : null}
        </div>

        <div className="ck-term__steps">
          {list.total === 0 ? (
            <p className="ck-term__line ck-term__muted">
              # no steps configured — use “Add step” to create items
            </p>
          ) : list.sections.map(([name, steps]) => (
            <div key={name} className="ck-term__section">
              <p className="ck-term__line ck-term__comment"># {name}</p>
              <ul className="ck-term__items">
                {steps.map((step) => {
                  const checked = list.isChecked(step.id);
                  const busy = list.busyId === step.id;
                  return (
                    <li key={step.id} className="ck-term__item" data-checked={checked || undefined}>
                      <button
                        type="button"
                        className="ck-term__toggle"
                        aria-pressed={checked}
                        disabled={busy}
                        onClick={() => list.toggle(step.id)}
                      >
                        <span className="ck-term__mark" aria-hidden="true">{checked ? '[x]' : '[ ]'}</span>
                        <span className="ck-term__text">{step.title}</span>
                      </button>
                      <span className="ck-term__actions">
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
          <footer className="ck-term__foot">
            <button type="button" className="ck-term__cmd" onClick={list.reset}>
              <span className="ck-term__ps1">$</span> reset
            </button>
          </footer>
        ) : null}
      </div>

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
