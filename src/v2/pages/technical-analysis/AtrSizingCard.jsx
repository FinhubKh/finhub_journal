import { useMemo } from 'react';
import { atrMultiples } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue, formatPct } from '../../../lib/technicalAnalysis/pairs';
import GlassCard from '../../ui/GlassCard';

const MULTIPLE_ROLES = {
  0.5: 'Tight stop',
  1: '1× daily move',
  1.5: 'Swing stop',
  2: 'Extended target',
};

/**
 * Live ATR stop-loss and target reference table derived from the latest daily ATR(period).
 * Gives traders immediate distance levels in the selected display unit without opening a day modal.
 */
export default function AtrSizingCard({ latest, period, unit, meta, scopeDate }) {
  const levels = useMemo(
    () => (latest ? atrMultiples(latest.atr, latest.close) : []),
    [latest],
  );

  if (levels.length === 0) return null;

  return (
    <GlassCard
      title="Stop & target reference"
      actions={<span className="ta-card-meta">ATR({period}){scopeDate ? ` · ${scopeDate}` : ''}</span>}
    >
      <div className="ta-sizing" role="list" aria-label={`ATR(${period}) stop and target multiples`}>
        {levels.map((m) => (
          <div key={m.mult} className="ta-sizing__row" role="listitem">
            <div className="ta-sizing__left">
              <span className="ta-sizing__mult num">{m.label}</span>
              <span className="ta-sizing__role">{MULTIPLE_ROLES[m.mult] || ''}</span>
            </div>
            <div className="ta-sizing__right num">
              <span className="ta-sizing__val">
                {formatAtrValue(m.value, { unit, meta, pctValue: m.pct })}
              </span>
              {unit !== 'pct' && m.pct != null ? (
                <span className="ta-sizing__pct">{formatPct(m.pct)}</span>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}
