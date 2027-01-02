import { useMemo } from 'react';
import { computeAtrExhaustion } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue, formatPrice } from '../../../lib/technicalAnalysis/pairs';

/**
 * Compact Daily ATR Exhaustion band embedded inside the hero panel.
 * Projects downside (H − ATR) and upside (L + ATR) boundaries around today's traded range.
 */
export default function AtrExhaustionCard({ latest, period, unit, meta, scopeDate }) {
  const ex = useMemo(() => computeAtrExhaustion(latest), [latest]);
  if (!ex) return null;

  const usedPct = Math.round(ex.usedPct);
  const downText = formatPrice(ex.downsideTarget, meta);
  const upText = formatPrice(ex.upsideTarget, meta);
  const closeText = formatPrice(ex.close, meta);

  const downRoomText = formatAtrValue(ex.downsideRoom, {
    unit,
    meta,
    pctValue: ex.downsideRoomPct,
    compact: true,
  });
  const upRoomText = formatAtrValue(ex.upsideRoom, {
    unit,
    meta,
    pctValue: ex.upsideRoomPct,
    compact: true,
  });
  const centerValue = ex.isExhausted
    ? `+${formatAtrValue(ex.excessMove, { unit, meta, pctValue: ex.excessPct })}`
    : formatAtrValue(ex.remainingRoom, { unit, meta, pctValue: ex.remainingPct });

  const spanLeft = Math.min(ex.lowMarkerPct, ex.highMarkerPct);
  const spanWidth = Math.max(2, Math.abs(ex.highMarkerPct - ex.lowMarkerPct));

  return (
    <div
      className="ta-exhaust"
      data-guide="exhaust"
      data-exhausted={ex.isExhausted || undefined}
      role="region"
      aria-label={`Daily ATR(${period}) exhaustion targets for ${meta?.label || ''}`}
    >
      <div className="ta-exhaust__grid">
        <div className="ta-exhaust__end">
          <span className="ta-exhaust__lbl">Downside Target</span>
          <div className="ta-exhaust__val-line ta-num">
            <span className="ta-exhaust__price">{downText}</span>
            <span className="ta-exhaust__room-sub">−{downRoomText}</span>
          </div>
        </div>

        <div className="ta-exhaust__mid">
          <div className="ta-exhaust__mid-top">
            <span className="ta-exhaust__status ta-num">
              <strong>{ex.isExhausted ? `${centerValue} beyond ATR(${period})` : `${centerValue} room left`}</strong>
              <span className="ta-exhaust__sep" aria-hidden="true">·</span>
              <span>{usedPct}% used</span>
            </span>
            <span className="ta-exhaust__last ta-num">
              Last {closeText}{scopeDate ? ` · ${scopeDate}` : ''}
            </span>
          </div>

          <div className="ta-exhaust__rail" aria-hidden="true">
            <span
              className="ta-exhaust__band"
              style={{ left: `${spanLeft}%`, width: `${spanWidth}%` }}
            />
            <span
              className="ta-exhaust__dot"
              style={{ left: `${ex.closeMarkerPct}%` }}
              title={`Last close ${closeText}`}
            />
          </div>

          <div className="ta-exhaust__ticks ta-num">
            <span>H − ATR</span>
            <span>Day {formatPrice(ex.low, meta)} – {formatPrice(ex.high, meta)}</span>
            <span>L + ATR</span>
          </div>
        </div>

        <div className="ta-exhaust__end ta-exhaust__end--right">
          <span className="ta-exhaust__lbl">Upside Target</span>
          <div className="ta-exhaust__val-line ta-num">
            <span className="ta-exhaust__room-sub">+{upRoomText}</span>
            <span className="ta-exhaust__price">{upText}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
