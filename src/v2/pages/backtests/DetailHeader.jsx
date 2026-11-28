import { useState } from 'react';
import { LuArrowLeft, LuCopy, LuRefreshCw } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { fmtDateShort } from '../../../lib/format';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import FileButton from '../../ui/FileButton';
import { IconButton } from '../../ui/IconButton';

function subtitle(meta) {
  if (!meta) return '';
  const prefix = meta.symbol ? `${meta.symbol} · ` : '';
  return meta.rangeFrom && meta.rangeTo
    ? `${prefix}${fmtDateShort(meta.rangeFrom)} → ${fmtDateShort(meta.rangeTo)}`
    : `${prefix}Upload an MT5 report to populate this backtest`;
}

/** bt = useBacktestDetail(), upload = useMt5Upload(). */
export default function DetailHeader({ bt, upload, accept, onBack }) {
  const [confirmReset, setConfirmReset] = useState(false);
  const showActions = bt.hasUpload && !upload.preview;

  async function copy() {
    if (await bt.copyLink()) toast.success('Link copied');
  }

  return (
    <header className="bt-head">
      <div className="bt-head__main">
        <IconButton label="Back to strategies" onClick={onBack}>
          <LuArrowLeft aria-hidden="true" />
        </IconButton>
        <div className="bt-head__text">
          {/* The badge sits beside the heading, not inside it, so the heading is just the name. */}
          <div className="bt-head__title">
            <h2 className="bt-head__name" title={bt.meta?.name || undefined}>{bt.meta?.name || 'Strategy'}</h2>
            {bt.hasUpload ? <Badge tone={bt.isPublic ? 'good' : 'warn'}>{bt.isPublic ? 'Public' : 'Private'}</Badge> : null}
          </div>
          <p className="bt-head__sub">{subtitle(bt.meta)}</p>
        </div>
      </div>

      {showActions ? (
        <div className="bt-head__actions">
          <FileButton accept={accept} onChange={upload.onFile} disabled={upload.parsing}>
            {upload.parsing ? 'Parsing…' : 'Re-upload'}
          </FileButton>
          <Button variant={bt.isPublic ? 'ghost' : 'primary'} disabled={bt.busy} onClick={bt.togglePublic}>
            {bt.isPublic ? 'Unpublish' : 'Publish'}
          </Button>
          {bt.isPublic && bt.shareUrl ? (
            <div className="bt-share">
              <input
                className="bt-share__url"
                readOnly
                value={bt.shareUrl}
                aria-label="Share link"
                onFocus={(e) => e.target.select()}
              />
              <IconButton label="Copy link" onClick={copy}>
                <LuCopy aria-hidden="true" />
              </IconButton>
              <IconButton label="Reset link" disabled={bt.busy} onClick={() => setConfirmReset(true)}>
                <LuRefreshCw aria-hidden="true" />
              </IconButton>
            </div>
          ) : null}
        </div>
      ) : null}

      <ConfirmModal
        open={confirmReset}
        title="Reset share link?"
        message="The current link will stop working. Anyone you shared it with will need the new one."
        confirmLabel="Reset link"
        busyLabel="Resetting…"
        tone="danger"
        onConfirm={async () => {
          await bt.regenerateLink();
          setConfirmReset(false);
        }}
        onClose={() => setConfirmReset(false)}
      />
    </header>
  );
}
