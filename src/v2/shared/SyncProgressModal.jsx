import { useId } from 'react';
import { syncFootnote, syncProgressCopy, syncStageLabel } from '../../lib/syncNow';
import { Button } from '../ui/Button';
import Modal from '../ui/Modal';
import './controls.css';

/**
 * Investor-sync / connect-verify progress. Escape, scrim, close, and
 * "Continue in background" all call onBackground — the job keeps running.
 * `kind`: 'sync' | 'verify'.
 *
 * Intentionally opaque: no pipeline / terminal / queue steps for end users.
 */
export default function SyncProgressModal({ open, accountName, stage, platform, onBackground, kind = 'sync' }) {
  const leadId = useId();
  const copy = syncProgressCopy(accountName, platform, kind);
  const status = syncStageLabel(stage, platform);

  return (
    <Modal
      open={open}
      onClose={onBackground}
      title={copy.title}
      role="alertdialog"
      describedBy={leadId}
      footer={<Button className="hc-grow" onClick={onBackground} data-autofocus>Continue in background</Button>}
    >
      <div className="hc-sync-progress" aria-busy="true">
        <div className="hc-sync-progress__hero">
          <span className="hc-sync-progress__orb" aria-hidden="true">
            <span className="hc-sync-progress__ring" />
          </span>
          <div className="hc-sync-progress__copy">
            <p id={leadId} className="hc-lead">{copy.lead}</p>
            <p className="hc-sync-progress__status">{status}</p>
          </div>
        </div>
        <p className="hc-foot">{syncFootnote(stage, platform)}</p>
      </div>
    </Modal>
  );
}
