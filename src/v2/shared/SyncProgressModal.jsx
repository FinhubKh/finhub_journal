import { useId } from 'react';
import { LuCircle, LuCircleCheck } from 'react-icons/lu';
import { syncFootnote, syncProgressCopy, syncSteps } from '../../lib/syncNow';
import { Button } from '../ui/Button';
import Modal from '../ui/Modal';
import './controls.css';

/**
 * Investor-sync / connect-verify progress. `stage` mirrors investor_credentials.sync_stage
 * (or `connecting` while Connect verifies the login). Escape, the scrim, the close button and
 * "Continue in background" all call onBackground: the job keeps running.
 * `kind`: 'sync' | 'verify'.
 */
export default function SyncProgressModal({ open, accountName, stage, platform, onBackground, kind = 'sync' }) {
  const leadId = useId();
  const copy = syncProgressCopy(accountName, platform, kind);
  const steps = syncSteps(stage, platform);

  return (
    <Modal
      open={open}
      onClose={onBackground}
      title={copy.title}
      role="alertdialog"
      describedBy={leadId}
      footer={<Button className="hc-grow" onClick={onBackground} data-autofocus>Continue in background</Button>}
    >
      <p id={leadId} className="hc-lead">{copy.lead}</p>
      <ol className="hc-steps" aria-busy="true">
        {steps.map((s) => (
          <li key={s.stage} className="hc-step" data-status={s.status}>
            {s.status === 'done' ? <LuCircleCheck className="hc-step__icon" aria-hidden="true" /> : null}
            {s.status === 'active' ? <span className="hc-step__spin" aria-hidden="true" /> : null}
            {s.status === 'pending' ? <LuCircle className="hc-step__icon" aria-hidden="true" /> : null}
            <span>{s.label}</span>
            {s.status === 'active' ? <span className="sr-only"> (in progress)</span> : null}
            {s.status === 'done' ? <span className="sr-only"> (done)</span> : null}
          </li>
        ))}
      </ol>
      <p className="hc-foot">{syncFootnote(stage, platform)}</p>
    </Modal>
  );
}
