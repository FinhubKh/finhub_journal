import { LuArrowRight, LuTrash2, LuUpload } from 'react-icons/lu';
import { backtestRowView } from '../../../lib/backtestView';
import { fmtPnlStrict } from '../../../lib/format';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';

export default function StrategyCard({ row, onOpen, onDelete }) {
  const v = backtestRowView(row);
  return (
    <article className="v2-glass bt-card" data-tone={v.hasUpload ? v.pnlTone : 'warn'}>
      <span className="bt-card__accent" aria-hidden="true" />
      <header>
        <h3 className="bt-card__name" title={v.name}>{v.name}</h3>
        <p className="bt-card__meta">
          <span className="bt-card__sym">{v.symbol}</span>
          {v.hasUpload ? <span>{v.range}</span> : null}
        </p>
      </header>

      {v.hasUpload ? (
        <dl className="bt-card__stats">
          <div>
            <dt>Net profit</dt>
            <dd className="num bt-tone" data-tone={v.pnlTone}>{fmtPnlStrict(v.pnl, v.currency)}</dd>
          </div>
          <div>
            <dt>Trades</dt>
            <dd className="num">{v.trades}</dd>
          </div>
        </dl>
      ) : (
        <p className="bt-card__await">
          <LuUpload aria-hidden="true" />
          Upload an MT5 report
        </p>
      )}

      <footer className="bt-card__foot">
        <Button variant="primary" className="bt-card__open" onClick={onOpen}>
          Open strategy
          <LuArrowRight aria-hidden="true" />
        </Button>
        <IconButton label={`Delete ${v.name}`} onClick={onDelete}>
          <LuTrash2 aria-hidden="true" />
        </IconButton>
      </footer>
    </article>
  );
}
