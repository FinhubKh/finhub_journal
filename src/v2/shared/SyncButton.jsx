import { LuRefreshCw } from 'react-icons/lu';
import { useSyncNow } from '../../hooks/useSyncNow';
import { Button } from '../ui/Button';
import SyncProgressModal from './SyncProgressModal';
import './controls.css';

/**
 * "Sync data" for the viewed account. variant 'inline' (Log) shows a status line next to the
 * button; 'toolbar' (Overview) folds a short status into the button.
 */
export default function SyncButton({ variant = 'inline' }) {
  const s = useSyncNow();
  const toolbar = variant === 'toolbar';
  const { summary } = s;

  return (
    <>
      <div className="hc-sync">
        <Button
          onClick={() => void s.run()}
          disabled={s.busy || s.loadingStatus}
          title={s.title}
          aria-busy={s.busy || s.loadingStatus}
        >
          <LuRefreshCw aria-hidden="true" className={s.busy ? 'hc-spin' : undefined} />
          {toolbar ? (
            <>
              <span>{s.busy ? 'Syncing…' : 'Sync'}</span>
              {summary?.short && !s.busy ? <span className="hc-meta">{summary.short}</span> : null}
            </>
          ) : (
            <span>{s.busy ? 'Syncing…' : 'Sync data'}</span>
          )}
        </Button>
        {!toolbar && summary ? (
          <p className="hc-sync__status" data-tone={summary.tone} title={summary.title || undefined}>
            {summary.text}
          </p>
        ) : null}
      </div>
      <SyncProgressModal
        open={s.modalOpen}
        accountName={s.activeAccount?.name}
        stage={s.investorStatus?.sync_stage}
        platform={s.activeAccount?.platform}
        onBackground={s.background}
      />
    </>
  );
}
