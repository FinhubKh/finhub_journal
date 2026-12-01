import { fmtPnlStrict } from '../../../lib/format';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import StatGrid from '../../ui/StatGrid';

/** upload = useMt5Upload() with a parsed `preview`. */
export default function UploadPreview({ upload }) {
  const p = upload.preview;
  return (
    <GlassCard className="bt-preview" title="Upload preview" actions={<Badge tone="good">Ready to save</Badge>}>
      <p className="v2-dim">{upload.fileLabel ? `File: ${upload.fileLabel}` : 'Ready to save'}</p>
      <StatGrid
        items={[
          { label: 'Currency', value: (p.currencyRaw || p.currency).toUpperCase() },
          { label: 'Range', value: `${p.rangeFrom} → ${p.rangeTo}` },
          { label: 'Net profit', value: fmtPnlStrict(p.totalPnl, p.currency, { group: true }), tone: p.totalPnl >= 0 ? 'good' : 'bad' },
          { label: 'Closed deals', value: String(p.tradeCount), hint: `${p.wins || 0}W · ${p.losses || 0}L` },
        ]}
      />
      {p.currencyWarning ? (
        <p className="bt-warn">
          Could not recognise report currency "{p.currencyRaw || 'unknown'}". Treating values as USD.
        </p>
      ) : null}
      <div className="bt-preview__actions">
        <Button variant="primary" disabled={upload.saving} onClick={upload.save}>
          {upload.saving ? 'Saving…' : 'Save report'}
        </Button>
        <Button disabled={upload.saving} onClick={upload.cancel}>Cancel</Button>
      </div>
    </GlassCard>
  );
}
