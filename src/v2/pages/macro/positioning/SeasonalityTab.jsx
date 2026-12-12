import { useMemo } from 'react';
import { usePositioningData } from '../../../../hooks/usePositioningData';
import { formatPct, MIN_RELIABLE_YEARS, seasonality } from '../../../../lib/positioning/analysis';
import { MONTH_NAMES } from '../../../../lib/positioning/markets';
import GlassCard from '../../../ui/GlassCard';
import Table from '../../../ui/Table';
import { DataState } from './shared';

function Bars({ stats, current }) {
  const max = Math.max(1, ...stats.map((s) => Math.abs(s.avg ?? 0)));
  return (
    <div className="pos-season" role="img" aria-label="Average return by month">
      {stats.map((s) => {
        const h = s.avg === null ? 0 : (Math.abs(s.avg) / max) * 50;
        return (
          <div key={s.month} className="pos-season__col" data-current={s.month === current ? 'true' : undefined}>
            <div className="pos-season__plot">
              <span className="pos-season__bar" data-neg={s.avg !== null && s.avg < 0 ? 'true' : undefined} style={{ height: `${h}%`, [s.avg !== null && s.avg < 0 ? 'top' : 'bottom']: '50%' }} />
            </div>
            <span className="pos-season__label">{MONTH_NAMES[s.month - 1]}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function SeasonalityTab({ market }) {
  const { data, loading, error, retry } = usePositioningData('seasonality', market);
  const stats = useMemo(() => (data ? seasonality(data.months) : null), [data]);
  const now = new Date().getUTCMonth() + 1;
  const cur = stats?.[now - 1];

  return (
    <DataState loading={loading} error={error} retry={retry}>
      {stats ? (
        <div className="pos-stack">
          {cur && cur.n > 0 ? (
            <GlassCard title={`${MONTH_NAMES[now - 1]}, the current month`}>
              <p className="pos-read">
                Historically it averaged <strong>{formatPct(cur.avg)}</strong> and closed higher in <strong>{Math.round(cur.winRate)}%</strong> of{' '}
                {cur.n} years (best {formatPct(cur.best)}, worst {formatPct(cur.worst)}).
              </p>
              {cur.n < MIN_RELIABLE_YEARS ? <p className="pos-note">Only {cur.n} years of data, so treat this as weak evidence.</p> : null}
            </GlassCard>
          ) : null}

          <GlassCard title="Average return by month">
            <Bars stats={stats} current={now} />
          </GlassCard>

          <GlassCard title="Month by month">
            <Table label="Seasonality by month" minWidth={520}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">Average</th>
                  <th className="num">Median</th>
                  <th className="num">Up months</th>
                  <th className="num">Best</th>
                  <th className="num">Worst</th>
                  <th className="num">Years</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => (
                  <tr key={s.month}>
                    <td>{MONTH_NAMES[s.month - 1]}</td>
                    <td className="num">{formatPct(s.avg)}</td>
                    <td className="num">{formatPct(s.median)}</td>
                    <td className="num">{s.winRate === null ? '-' : `${Math.round(s.winRate)}%`}</td>
                    <td className="num">{formatPct(s.best)}</td>
                    <td className="num">{formatPct(s.worst)}</td>
                    <td className="num">{s.n}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </GlassCard>
          <p className="mc-attrib">
            Calculated from monthly closes (Yahoo Finance; futures or spot rates depending on the market). Past patterns do not predict the next
            month; with few years of data one unusual year can dominate an average.
          </p>
        </div>
      ) : null}
    </DataState>
  );
}
