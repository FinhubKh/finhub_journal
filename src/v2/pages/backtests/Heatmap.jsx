import { useMemo } from 'react';
import { MONTHS_SHORT } from '../../../lib/calendarCells';
import { fmtPnlStrict } from '../../../lib/format';
import { compactPnl, heatCellLabel, heatmapSummary, heatmapYears } from '../../../lib/heatmapView';
import GlassCard from '../../ui/GlassCard';

const LEVELS = [1, 2, 3, 4];

export default function Heatmap({
  daily,
  denomination,
  title = 'Monthly heatmap',
  showSummary = true,
  compact = false,
  headerAction = null,
}) {
  const years = useMemo(() => heatmapYears(daily), [daily]);
  const summary = useMemo(() => heatmapSummary(years), [years]);

  if (years.length === 0) {
    return (
      <GlassCard title={title}>
        <p className="v2-empty">No data available for the heatmap.</p>
      </GlassCard>
    );
  }

  const positivePct = summary.activeMonths > 0
    ? Math.round((summary.greenMonths / summary.activeMonths) * 100)
    : 0;

  return (
    <GlassCard
      className={`bt-heatcard${compact ? ' bt-heatcard--compact' : ''}`}
      title={title}
      actions={(
        <div className="bt-heat__actions">
          <div className="bt-heat__legend" aria-hidden="true">
            <span>Loss</span>
            <span className="bt-heat__swatches">
              {[...LEVELS].reverse().map((lvl) => (
                <i key={`b-${lvl}`} className="bt-heat__swatch" data-tone="bad" data-level={lvl} />
              ))}
            </span>
            <span className="bt-heat__swatch-sep" />
            <span className="bt-heat__swatches">
              {LEVELS.map((lvl) => (
                <i key={`g-${lvl}`} className="bt-heat__swatch" data-tone="good" data-level={lvl} />
              ))}
            </span>
            <span>Profit</span>
          </div>
          <span className="v2-dim bt-heat__meta">
            {summary.activeMonths} active mo · {years.length} yr{years.length !== 1 ? 's' : ''}
          </span>
          {headerAction}
        </div>
      )}
    >
      {showSummary && !compact ? (
        <dl className="bt-heat__summary">
          <div className="bt-heat__stat">
            <dt>Green months</dt>
            <dd className="num" data-tone={summary.greenMonths > summary.redMonths ? 'good' : summary.redMonths > 0 ? 'bad' : 'neutral'}>
              {summary.greenMonths} / {summary.activeMonths}
            </dd>
            <span className="bt-heat__stat-sub">{positivePct}% positive · {summary.redMonths} red</span>
          </div>
          <div className="bt-heat__stat">
            <dt>Avg active month</dt>
            <dd className="num" data-tone={summary.avgMonthPnl > 0 ? 'good' : summary.avgMonthPnl < 0 ? 'bad' : 'neutral'}>
              {fmtPnlStrict(summary.avgMonthPnl, denomination, { group: true })}
            </dd>
            <span className="bt-heat__stat-sub">{summary.totalTrades.toLocaleString('en-US')} trades total</span>
          </div>
          <div className="bt-heat__stat">
            <dt>Best month</dt>
            <dd className="num" data-tone={summary.bestMonth && summary.bestMonth.pnl > 0 ? 'good' : summary.bestMonth && summary.bestMonth.pnl < 0 ? 'bad' : 'neutral'}>
              {summary.bestMonth ? fmtPnlStrict(summary.bestMonth.pnl, denomination, { group: true }) : '—'}
            </dd>
            <span className="bt-heat__stat-sub">
              {summary.bestMonth ? `${summary.bestMonth.label} ${summary.bestMonth.year} · ${summary.bestMonth.trades}t` : 'No closed months'}
            </span>
          </div>
          <div className="bt-heat__stat">
            <dt>Worst month</dt>
            <dd className="num" data-tone={summary.worstMonth && summary.worstMonth.pnl < 0 ? 'bad' : summary.worstMonth && summary.worstMonth.pnl > 0 ? 'good' : 'neutral'}>
              {summary.worstMonth ? fmtPnlStrict(summary.worstMonth.pnl, denomination, { group: true }) : '—'}
            </dd>
            <span className="bt-heat__stat-sub">
              {summary.worstMonth ? `${summary.worstMonth.label} ${summary.worstMonth.year} · ${summary.worstMonth.trades}t` : 'No closed months'}
            </span>
          </div>
        </dl>
      ) : null}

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
                  <span
                    key={m.month}
                    role="cell"
                    className="bt-heat__cell"
                    data-tone={m.tone}
                    data-level={m.level || 0}
                    title={label}
                    aria-label={label}
                  >
                    {m.hasActivity ? (
                      <>
                        <span className="bt-heat__val">{compactPnl(m.pnl, denomination)}</span>
                        <span className="bt-heat__trades">{m.trades}t</span>
                      </>
                    ) : (
                      <span className="bt-heat__empty" aria-hidden="true">·</span>
                    )}
                  </span>
                );
              })}
              <span
                role="cell"
                className="bt-heat__cell bt-heat__cell--total"
                data-tone={y.tone}
                title={`${y.year} total: ${fmtPnlStrict(y.pnl, denomination, { group: true })} · ${y.trades} trades`}
              >
                <span className="bt-heat__val">{compactPnl(y.pnl, denomination)}</span>
                <span className="bt-heat__trades">{y.trades}t</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </GlassCard>
  );
}
