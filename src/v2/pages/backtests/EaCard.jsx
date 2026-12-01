import { useState } from 'react';
import { LuBot, LuDownload, LuSparkles, LuTrash2, LuUpload } from 'react-icons/lu';
import { useStrategyEa } from '../../../hooks/useStrategyEa';
import { fmtDateShort } from '../../../lib/format';
import { EA_ACCEPT, fmtFileSize } from '../../../lib/strategyEa';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import FileButton from '../../ui/FileButton';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Skeleton from '../../ui/Skeleton';

/** The strategy's Expert Advisor: upload / replace / download / remove, plus the (coming soon) auto backtest. */
export default function EaCard({ backtestId }) {
  const ea = useStrategyEa(backtestId);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const file = ea.ea;

  let body;
  if (ea.loading) {
    body = <Skeleton height={44} />;
  } else if (file) {
    body = (
      <div className="bt-ea__file">
        <span className="bt-ea__icon"><LuBot aria-hidden="true" /></span>
        <div className="bt-ea__text">
          <p className="bt-ea__name" title={file.name}>{file.name}</p>
          <p className="bt-ea__meta">
            {fmtFileSize(file.size)}
            {file.updatedAt ? ` · uploaded ${fmtDateShort(file.updatedAt.slice(0, 10))}` : ''}
          </p>
        </div>
        <div className="bt-ea__actions">
          <IconButton label={`Download ${file.name}`} onClick={ea.download} disabled={ea.busy}>
            <LuDownload aria-hidden="true" />
          </IconButton>
          <FileButton accept={EA_ACCEPT} onChange={ea.onFile} disabled={ea.busy}>
            {ea.busy ? 'Uploading…' : 'Replace'}
          </FileButton>
          <IconButton label={`Remove ${file.name}`} onClick={() => setConfirmRemove(true)} disabled={ea.busy}>
            <LuTrash2 aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="bt-ea__file bt-ea__file--empty">
        <span className="bt-ea__icon"><LuBot aria-hidden="true" /></span>
        <div className="bt-ea__text">
          <p className="bt-ea__name">No EA uploaded</p>
          <p className="bt-ea__meta">Upload the Expert Advisor behind this strategy (.ex5, .mq5, .ex4 or .mq4, up to 10 MB).</p>
        </div>
        <div className="bt-ea__actions">
          <FileButton variant="primary" accept={EA_ACCEPT} onChange={ea.onFile} disabled={ea.busy}>
            <LuUpload aria-hidden="true" />
            {ea.busy ? 'Uploading…' : 'Upload EA'}
          </FileButton>
        </div>
      </div>
    );
  }

  return (
    <GlassCard className="bt-ea" title="Expert Advisor (EA)">
      {ea.error ? <p className="bt-error" role="alert">{ea.error}</p> : body}

      <div className="bt-ea__auto">
        <div className="bt-ea__text">
          <p className="bt-ea__name">
            Auto backtest <Badge tone="accent">Coming soon</Badge>
          </p>
          <p className="bt-ea__meta">Run this EA in the Strategy Tester automatically and get the report here, no MT5 needed.</p>
        </div>
        <Button disabled aria-disabled="true" title="Coming soon">
          <LuSparkles aria-hidden="true" />
          Auto backtest
        </Button>
      </div>

      <ConfirmModal
        open={confirmRemove}
        title={file ? `Remove ${file.name}?` : ''}
        message="The EA file will be deleted from this strategy. Your uploaded report stays."
        confirmLabel="Remove"
        busyLabel="Removing…"
        tone="danger"
        onConfirm={async () => {
          await ea.remove();
          setConfirmRemove(false);
        }}
        onClose={() => setConfirmRemove(false)}
      />
    </GlassCard>
  );
}
