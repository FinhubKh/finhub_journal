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
      <span className="bt-card__accent" aria-hidden="true" />

      <header className="bt-card__head">
        <div className="bt-card__titles">
          <h3 className="bt-card__name" title={v.name}>{v.name}</h3>
          <p className="bt-card__meta">
            {v.hasUpload ? (
              <>
                <Badge>{v.symbol}</Badge>
                <span className="bt-card__range">{v.range}</span>
              </>
            ) : (
              <Badge tone="warn">Awaiting report</Badge>
            )}
          </p>
        </div>
        <IconButton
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
          <div>
            <dt>Net profit</dt>
            <dd className="num bt-tone" data-tone={v.pnlTone}>{fmtPnlStrict(v.pnl, v.currency, { group: true })}</dd>
          </div>
          <div>
            <dt>Win rate</dt>
            <dd className="num bt-tone" data-tone={v.winRateTone}>{v.winRate}%</dd>
          </div>
          <div>
            <dt>Profit factor</dt>
            <dd className="num bt-tone" data-tone={v.pfTone}>{v.pf}</dd>
          </div>
          <div>
            <dt>Trades</dt>
            <dd className="num">{v.trades}</dd>
          </div>
        </dl>
      ) : (
        <p className="bt-card__await">
          <LuUpload aria-hidden="true" />
          Upload an MT5 Strategy Tester HTML report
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
