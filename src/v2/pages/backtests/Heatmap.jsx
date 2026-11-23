import { useMemo } from 'react';
import { MONTHS_SHORT } from '../../../lib/calendarCells';
import { compactPnl, heatCellLabel, heatmapYears } from '../../../lib/heatmapView';
import GlassCard from '../../ui/GlassCard';

export default function Heatmap({ daily, denomination }) {
  const years = useMemo(() => heatmapYears(daily), [daily]);

  if (years.length === 0) {
    return (
      <GlassCard title="Monthly heatmap">
        <p className="v2-empty">No data available for the heatmap.</p>
      </GlassCard>
    );
  }

  return (
    <GlassCard
      title="Monthly heatmap"
      actions={<span className="v2-dim">{years.length} year{years.length !== 1 ? 's' : ''}</span>}
    >
      <div className="bt-heat__scroll">
        <div className="bt-heat" role="table" aria-label="PnL by month">
          <div className="bt-heat__row" role="row">
            <span role="columnheader" aria-label="Year" />
            {MONTHS_SHORT.map((m) => <span key={m} role="columnheader" className="bt-heat__head">{m}</span>)}
            <span role="columnheader" className="bt-heat__head">Total</span>
          </div>
          {years.map((y) => (
            <div key={y.year} className="bt-heat__row" role="row">
              <span role="rowheader" className="bt-heat__year">
                <strong>{y.year}</strong>
                <span>{y.winRate}% WR</span>
              </span>
              {y.months.map((m) => {
                const label = heatCellLabel(m, y.year, denomination);
                return (
                  <span key={m.month} role="cell" className="bt-heat__cell" data-tone={m.tone} title={label} aria-label={label}>
                    {m.hasActivity ? (
                      <>
                        <span>{compactPnl(m.pnl, denomination)}</span>
                        <span className="bt-heat__trades">{m.trades}t</span>
                      </>
                    ) : (
                      <span aria-hidden="true">·</span>
                    )}
                  </span>
                );
              })}
              <span role="cell" className="bt-heat__cell" data-tone={y.tone}>
                {compactPnl(y.pnl, denomination)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </GlassCard>
  );
}
