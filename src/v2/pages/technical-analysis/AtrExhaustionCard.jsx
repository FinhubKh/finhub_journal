import { useMemo } from 'react';
import { computeAtrExhaustion } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue, formatPrice } from '../../../lib/technicalAnalysis/pairs';

/**
 * Daily ATR Exhaustion band ("Room Left Today"):
 * Projects upside (Day Low + 1× ATR) and downside (Day High − 1× ATR) exhaustion boundaries
 * alongside today's traded range and remaining room.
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
    <section
      className="v2-glass ta-exhaust"
      data-exhausted={ex.isExhausted || undefined}
      aria-label={`Daily ATR(${period}) exhaustion targets for ${meta?.label || ''}`}
    >
      <div className="ta-exhaust__head">
        <div className="ta-exhaust__head-left">
          <h2 className="ta-exhaust__title">Daily ATR({period}) Exhaustion</h2>
          <span className="ta-exhaust__close num">
            Last {closeText}{scopeDate ? ` · ${scopeDate}` : ''}
          </span>
        </div>
        <span className="ta-exhaust__pill num" data-exhausted={ex.isExhausted || undefined}>
          {ex.isExhausted ? `${usedPct}% · Exhausted` : `${usedPct}% of ATR used`}
        </span>
      </div>

      <div className="ta-exhaust__body">
        <div className="ta-exhaust__cols">
          <div className="ta-exhaust__col">
            <span className="ta-exhaust__lbl">Downside Target (H − ATR)</span>
            <span className="ta-exhaust__price num">{downText}</span>
            <span className="ta-exhaust__sub num">{downRoomText} room down</span>
          </div>

          <div className="ta-exhaust__col ta-exhaust__col--center">
            <span className="ta-exhaust__lbl">
              {ex.isExhausted ? 'Beyond Daily ATR' : 'Daily Room Left'}
            </span>
            <span className="ta-exhaust__room num">{centerValue}</span>
            <span className="ta-exhaust__sub num">
              Day {formatPrice(ex.low, meta)} – {formatPrice(ex.high, meta)}
            </span>
          </div>

          <div className="ta-exhaust__col ta-exhaust__col--end">
            <span className="ta-exhaust__lbl">Upside Target (L + ATR)</span>
            <span className="ta-exhaust__price num">{upText}</span>
            <span className="ta-exhaust__sub num">{upRoomText} room up</span>
          </div>
        </div>

        <div className="ta-exhaust__gauge" aria-hidden="true">
          <div className="ta-exhaust__rail">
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
          <div className="ta-exhaust__ticks num">
            <span>−1× ATR</span>
            <span>Session range vs projected exhaustion</span>
            <span>+1× ATR</span>
          </div>
        </div>
      </div>
    </section>
  );
}
