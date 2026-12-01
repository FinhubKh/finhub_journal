import { LuArrowRight, LuTrash2, LuUpload } from 'react-icons/lu';
import { backtestRowView } from '../../../lib/backtestView';
import { fmtPnlStrict } from '../../../lib/format';
import Badge from '../../ui/Badge';
import { IconButton } from '../../ui/IconButton';

export default function StrategyCard({ row, onOpen, onDelete }) {
  const v = backtestRowView(row);

  function onKeyDown(e) {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  }

  return (
    <article
      className="v2-glass bt-card"
      data-tone={v.hasUpload ? v.pnlTone : 'warn'}
      data-clickable="true"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      aria-label={`Open strategy ${v.name}`}
    >
      <span className="bt-card__stripe" aria-hidden="true" />

      <header className="bt-card__head">
        <div className="bt-card__titles">
          <h3 className="bt-card__name" title={v.name}>{v.name}</h3>
          <p className="bt-card__meta">
            {v.hasUpload ? (
              <>
                <Badge>{v.symbol}</Badge>
                <span className="bt-card__range">{v.range}</span>
              </>
            ) : v.autoStatus === 'queued' || v.autoStatus === 'running' ? (
              <Badge tone="accent">{v.autoStatus === 'running' ? 'Auto testing…' : 'Auto queued'}</Badge>
            ) : v.autoStatus === 'error' ? (
              <Badge tone="bad">Auto failed</Badge>
            ) : (
              <Badge tone="warn">Awaiting report</Badge>
            )}
          </p>
        </div>
        <IconButton
          className="bt-danger"
          label={`Delete ${v.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <LuTrash2 aria-hidden="true" />
        </IconButton>
      </header>

      {v.hasUpload ? (
        <dl className="bt-card__stats">
          <div className="bt-card__stat bt-card__stat--hero">
            <dt>Net profit</dt>
            <dd className="num bt-tone" data-tone={v.pnlTone}>{fmtPnlStrict(v.pnl, v.currency, { group: true })}</dd>
          </div>
          <div className="bt-card__stat">
            <dt>Win rate</dt>
            <dd className="num bt-tone" data-tone={v.winRateTone}>{v.winRate}%</dd>
          </div>
          <div className="bt-card__stat">
            <dt>Profit factor</dt>
            <dd className="num bt-tone" data-tone={v.pfTone}>{v.pf}</dd>
          </div>
          <div className="bt-card__stat">
            <dt>Trades</dt>
            <dd className="num">{v.trades}</dd>
          </div>
        </dl>
      ) : (
        <p className="bt-card__await">
          <LuUpload aria-hidden="true" />
          {v.autoStatus === 'queued' || v.autoStatus === 'running'
            ? 'Cloud Strategy Tester is running — open to watch progress'
            : v.autoStatus === 'error'
              ? (v.autoError || 'Auto backtest failed — open to retry')
              : 'Upload an MT5 Strategy Tester HTML report or run Auto backtest'}
        </p>
      )}

      <footer className="bt-card__foot">
        <span className="bt-card__open">
          Open strategy
          <LuArrowRight aria-hidden="true" />
        </span>
      </footer>
    </article>
  );
}
