import { LuArrowDownRight, LuArrowUpRight, LuMinus } from 'react-icons/lu';
import { sparkAlt, sparklinePoints, trendText } from '../../../lib/macro';
import GlassCard from '../../ui/GlassCard';

const SPARK_W = 80;
const SPARK_H = 24;

/** Violet for up, grey for down / unchanged (no green / red outside P&L), plus screen-reader text. */
function TrendIcon({ trend }) {
  if (!trend) return null; // one point: nothing to compare with, so no arrow
  const Icon = trend === 'up' ? LuArrowUpRight : trend === 'down' ? LuArrowDownRight : LuMinus;
  return (
    <>
      <Icon className="mc-trend" data-trend={trend} aria-hidden="true" />
      <span className="sr-only">{`, ${trendText(trend)}`}</span>
    </>
  );
}

function Sparkline({ values, indicator }) {
  return (
    <svg
      className="mc-spark"
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      width={SPARK_W}
      height={SPARK_H}
      role="img"
      aria-label={sparkAlt(values, indicator)}
    >
      <polyline points={sparklinePoints(values, SPARK_W, SPARK_H)} />
    </svg>
  );
}

function IndicatorRow({ code, row, onOpen }) {
  const s = row.summary;
  if (!s) {
    return (
      <div className="mc-row mc-row--empty">
        <span className="mc-row__label">{row.label}</span>
        <span className="mc-row__na">Not available</span>
      </div>
    );
  }
  return (
    <button type="button" className="mc-row" aria-haspopup="dialog" onClick={() => onOpen(code, row.id)}>
      <span className="mc-row__label">{row.label}</span>
      <span className="mc-row__value">
        {s.latestText}
        <TrendIcon trend={s.trend} />
      </span>
      <span className="mc-row__meta">
        {s.previousText ? `prev ${s.previousText} · ` : ''}
        {s.asOf}
        {s.fromCalendar ? ' · calendar' : ''}
      </span>
      <Sparkline values={s.spark} indicator={row.id} />
    </button>
  );
}

/** One currency: code, central bank and its four indicator rows (each opens the history). */
export default function CurrencyCard({ card, onOpen }) {
  const headingId = `mc-${card.code}`;
  return (
    <GlassCard as="article" className="mc-card" aria-labelledby={headingId}>
      <header className="mc-card__head">
        <h3 id={headingId} className="mc-card__code">{card.code}</h3>
        <p className="mc-card__bank">{card.bank}</p>
      </header>
      <ul className="mc-rows">
        {card.rows.map((row) => (
          <li key={row.id}>
            <IndicatorRow code={card.code} row={row} onOpen={onOpen} />
          </li>
        ))}
      </ul>
      {card.notes.length ? <p className="mc-card__note">{card.notes.join(' · ')}</p> : null}
    </GlassCard>
  );
}
