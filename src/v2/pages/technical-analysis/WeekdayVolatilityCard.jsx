import { useMemo } from 'react';
import { summarizeAtrByWeekday } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue } from '../../../lib/technicalAnalysis/pairs';
import GlassCard from '../../ui/GlassCard';

/**
 * Day-of-week volatility profile: compares average daily High–Low range and Daily ATR
 * across Mon–Fri (or Mon–Sun for crypto) so traders can spot the quietest and most active days.
 */
export default function WeekdayVolatilityCard({ rows, scopeLabel, includeWeekends, period, unit, meta }) {
  const days = useMemo(
    () => summarizeAtrByWeekday(rows, { includeWeekends }),
    [rows, includeWeekends],
  );

  const metricKey = unit === 'pct' ? 'avgRangePct' : 'avgRange';
  const maxVal = Math.max(0, ...days.map((d) => d[metricKey] ?? 0));
  const peakIndex = days.reduce((best, d) => {
    if (d[metricKey] == null) return best;
    if (best === -1 || d[metricKey] > (days[best][metricKey] ?? -1)) return d.index;
    return best;
  }, -1);

  if (maxVal <= 0) return null;

  return (
    <GlassCard
      title="Volatility by weekday"
      actions={<span className="ta-card-meta">{scopeLabel}</span>}
      data-guide="weekday"
    >
      <div className="ta-weekday-head" aria-hidden="true">
        <span>Day</span>
        <span>Avg daily range</span>
        <span className="ta-weekday-head__vals">
          <span>Range</span>
          <span>ATR({period})</span>
        </span>
      </div>
      <div className="ta-weekdays" role="list" aria-label={`Average daily range by weekday for ${scopeLabel}`}>
        {days.map((d) => {
          const val = d[metricKey];
          const pctWidth = val != null && maxVal > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 0;
          const isPeak = d.index === peakIndex;
          const rangeStr = d.avgRange != null
            ? formatAtrValue(d.avgRange, { unit, meta, pctValue: d.avgRangePct, compact: true })
            : '—';
          const atrStr = d.avgAtr != null
            ? formatAtrValue(d.avgAtr, { unit, meta, pctValue: d.avgAtrPct, compact: true })
            : '—';

          return (
            <div key={d.label} className="ta-weekday" role="listitem" data-peak={isPeak || undefined}>
              <span className="ta-weekday__name">
                <span>{d.label}</span>
                {isPeak ? <span className="ta-weekday__peak">Peak</span> : null}
              </span>
              <span className="ta-weekday__track" aria-hidden="true">
                <span className="ta-weekday__fill" style={{ width: `${pctWidth}%` }} />
              </span>
              <span className="ta-weekday__vals ta-num">
                <span className="ta-weekday__rng" title="Average Daily High–Low Range">{rangeStr}</span>
                <span className="ta-weekday__atr" title={`Average Daily ATR(${period})`}>{atrStr}</span>
              </span>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
