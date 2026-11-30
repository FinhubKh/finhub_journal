import { LuImage } from 'react-icons/lu';
import Badge from '../../ui/Badge';

/** One manual journal entry card (cover screenshot when available). */
export default function EntryCard({ trade, view, coverUrl, onOpen }) {
  return (
    <button type="button" className="jb-card" onClick={() => onOpen(trade)}>
      <div className="jb-card__media" data-empty={!coverUrl || undefined}>
        {coverUrl ? (
          <img className="jb-card__cover" src={coverUrl} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="jb-card__placeholder">
            <LuImage aria-hidden="true" />
            No screenshot
          </span>
        )}
      </div>
      <div className="jb-card__body">
        <div className="jb-card__meta">
          <time className="jb-card__date" dateTime={trade.date}>{view.date}</time>
          <Badge tone={view.resultTone}>{view.resultLabel}</Badge>
        </div>
        <p className="jb-card__pnl" data-tone={view.pnlTone}>{view.pnl}</p>
        <p className="jb-card__notes">{trade.notes?.trim() || 'No notes'}</p>
        <p className="jb-card__foot">
          <span>{view.account}</span>
          {view.session !== '—' ? <span>{view.session}</span> : null}
        </p>
      </div>
    </button>
  );
}
