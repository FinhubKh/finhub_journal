import { useMemo } from 'react';
import { ANALYTICS_CHARTS, analyticsSeries, keyMetrics } from '../../../lib/compounding/planView';
import useChartTokens from '../../lib/useChartTokens';
import GlassCard from '../../ui/GlassCard';
import Kpi from '../../ui/Kpi';
import PlanLineChart from './PlanLineChart';
import { DISTRIBUTION_TONE, KPI_TONE } from './tones';

/** The plan's Analytics tab: key metrics, four line charts and the win / loss counts. */
export default function PlanAnalytics({ config, trades, stats }) {
  const tokens = useChartTokens();
  const charts = useMemo(() => analyticsSeries(config.startingBalance, trades), [config.startingBalance, trades]);

  return (
    <>
      <section className="pv-metrics" aria-label="Key metrics">
        <h3 className="pv-section">Key metrics</h3>
        <div className="pv-kpis">
          {keyMetrics(stats).map((m) => (
            <Kpi key={m.label} size="sm" label={m.label} value={m.value} tone={KPI_TONE[m.tone]} />
          ))}
        </div>
      </section>

      <div className="pv-charts">
        {ANALYTICS_CHARTS.map((c) => (
          <PlanLineChart
            key={c.key}
            title={c.title}
            labels={charts[c.key].labels}
            values={charts[c.key].values}
            tokens={tokens}
            colorKey={c.key === 'drawdown' ? 'bad' : 'accent'}
            emptyMessage={c.emptyMessage}
          />
        ))}
      </div>

      <GlassCard title="Win / loss distribution">
        <ul className="pv-dist">
          {charts.distribution.map((d) => (
            <li key={d.name} className="pv-dist__chip" data-tone={DISTRIBUTION_TONE[d.name]}>
              <span>{d.name}</span>
              <strong className="num">{d.value}</strong>
            </li>
          ))}
        </ul>
      </GlassCard>
    </>
  );
}
