import { useMemo } from 'react';
import { analyticsSeries, keyMetrics } from '../../lib/compounding/planView';
import { card, cardBody, cardTitle } from '../../lib/ui';
import { DistributionChip, LineChartCard, MetricCard, SectionBlock } from './CompoundingUI';

export default function AnalyticsPanel({ config, trades, stats }) {
  const charts = useMemo(() => analyticsSeries(config.startingBalance, trades), [config.startingBalance, trades]);

  return (
    <div className="space-y-6">
      <SectionBlock title="Key metrics">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {keyMetrics(stats).map((m) => (
            <MetricCard key={m.label} label={m.label} value={m.value} tone={m.tone} size="sm" />
          ))}
        </div>
      </SectionBlock>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <LineChartCard
          title="Balance growth / equity"
          labels={charts.equity.labels}
          values={charts.equity.values}
          color="#7c3aed"
          emptyMessage="Log wins and losses on the plan to plot equity."
        />
        <LineChartCard
          title="Drawdown"
          labels={charts.drawdown.labels}
          values={charts.drawdown.values}
          color="#e11d48"
          emptyMessage="No drawdown data yet."
        />
        <LineChartCard
          title="Daily profit"
          labels={charts.daily.labels}
          values={charts.daily.values}
          color="#7c3aed"
          emptyMessage="No daily P&L yet."
        />
        <LineChartCard
          title="Monthly profit"
          labels={charts.monthly.labels}
          values={charts.monthly.values}
          color="#2563eb"
          emptyMessage="No monthly P&L yet."
        />
      </div>

      <div className={`${card} ${cardBody}`}>
        <h3 className={`${cardTitle} mb-3`}>Win / loss distribution</h3>
        <div className="flex flex-wrap gap-3">
          {charts.distribution.map((item) => (
            <DistributionChip key={item.name} name={item.name} value={item.value} color={item.color} />
          ))}
        </div>
      </div>
    </div>
  );
}
