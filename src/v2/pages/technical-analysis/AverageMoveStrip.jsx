import { formatAtrValue, formatPct } from '../../../lib/technicalAnalysis/pairs';

const ORDER = ['daily', 'weekly', 'monthly', 'yearly'];

/**
 * Multi-timeframe average High–Low move strip (Daily, Weekly, Monthly, Yearly)
 * with live progress bars for the current period (Latest, WTD, MTD, YTD).
 */
export default function AverageMoveStrip({ moves, unit, meta }) {
  if (!moves) return null;
  const items = ORDER.map((key) => moves[key]).filter(Boolean);
  if (items.length === 0) return null;

  return (
    <div
      className="ta-moves__grid"
      data-guide="moves"
      role="region"
      aria-label={`Average ${meta?.label || ''} move across daily, weekly, monthly, and yearly timeframes`}
    >
      {items.map((item) => {
        const avgText = formatAtrValue(item.avgRange, {
          unit,
          meta,
          pctValue: item.avgRangePct,
        });
        const curText = formatAtrValue(item.currentRange, {
          unit,
          meta,
          pctValue: item.currentRangePct,
          compact: true,
        });
        const pctNum = Number.isFinite(item.progressPct) ? Math.round(item.progressPct) : null;
        const barWidth = pctNum != null ? Math.min(100, Math.max(4, pctNum)) : 0;
        const stretched = pctNum != null && pctNum >= 100;

        return (
          <div key={item.id} className="ta-move" data-stretched={stretched || undefined}>
            <div className="ta-move__top">
              <span className="ta-move__tf">{item.label}</span>
              <span className="ta-move__sample ta-num">
                {item.sampleCount}{item.sampleUnit} avg
              </span>
            </div>

            <div className="ta-move__val-row">
              <span className="ta-move__val ta-num">{avgText}</span>
              {unit !== 'pct' && item.avgRangePct != null ? (
                <span className="ta-move__avgpct ta-num">{formatPct(item.avgRangePct)}</span>
              ) : null}
            </div>

            <div className="ta-move__track" aria-hidden="true">
              <span className="ta-move__fill" style={{ width: `${barWidth}%` }} />
            </div>

            <div className="ta-move__foot ta-num">
              <span className="ta-move__cur">
                {item.currentLabel} {curText}
              </span>
              {pctNum != null ? (
                <span className="ta-move__pct">{pctNum}%</span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
