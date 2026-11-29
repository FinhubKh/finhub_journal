import { useId } from 'react';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import { nextMilestoneFor, riskMetrics, summaryMetrics } from '../../../lib/compounding/planView';
import { getTradesToGoalSummary } from '../../../lib/compounding/tradesToGoal';
import GlassCard from '../../ui/GlassCard';
import Kpi from '../../ui/Kpi';
import { KPI_TONE } from './tones';

function TradesToGoal({ config, currentBalance, tradesLogged }) {
  const { atGoal, winsFromStart, winsRemaining } = getTradesToGoalSummary(config, currentBalance, tradesLogged);
  return (
    <GlassCard className="pv-goal">
      <p className="pv-eyebrow">Trades to reach {formatMoney(config.targetBalance)}</p>
      {atGoal ? (
        <p className="pv-goal__done">Goal reached — you hit your target balance.</p>
      ) : (
        <div className="pv-goal__grid">
          <div>
            <p className="pv-goal__label">Wins needed from now</p>
            <p className="pv-goal__value num" data-accent="true">{winsRemaining}</p>
            <p className="pv-goal__hint">
              If every trade from {formatMoney(currentBalance)} is a win at {config.targetProfitPercent}%
            </p>
          </div>
          <div>
            <p className="pv-goal__label">Full all-win plan from start</p>
            <p className="pv-goal__value num">{winsFromStart}</p>
            <p className="pv-goal__hint">
              {formatMoney(config.startingBalance)} → {formatMoney(config.targetBalance)}
            </p>
          </div>
        </div>
      )}
    </GlassCard>
  );
}

function Progress({ config, stats }) {
  const next = nextMilestoneFor(config.startingBalance, config.targetBalance, stats.currentBalance);
  const pct = stats.progressPercent;
  const labelId = useId();
  return (
    <GlassCard className="pv-progress">
      <div className="pv-progress__top">
        <div>
          <p className="pv-eyebrow" id={labelId}>Progress to target</p>
          <p className="pv-progress__pct num">{pct.toFixed(1)}%</p>
        </div>
        <div className="pv-progress__of num">
          <span>{formatMoney(stats.currentBalance)}</span>
          <span>of {formatMoney(config.targetBalance)}</span>
        </div>
      </div>
      <div
        className="pv-bar-track"
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, pct)}
      >
        <span className="pv-bar-fill" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="pv-progress__ends num">
        <span>{formatMoney(config.startingBalance)}</span>
        {next ? <span className="pv-accent">Next: {formatMoney(next)}</span> : null}
        <span>{formatMoney(config.targetBalance)}</span>
      </div>
    </GlassCard>
  );
}

function MetricSection({ title, metrics }) {
  return (
    <section className="pv-metrics" aria-label={title}>
      <h3 className="pv-section">{title}</h3>
      <div className="pv-kpis">
        {metrics.map((m) => (
          <Kpi key={m.label} size="sm" label={m.label} value={m.value} tone={KPI_TONE[m.tone]} />
        ))}
      </div>
    </section>
  );
}

/** The plan's Overview tab. */
export default function PlanOverview({ config, stats }) {
  return (
    <>
      <TradesToGoal config={config} currentBalance={stats.currentBalance} tradesLogged={stats.totalTrades} />
      <Progress config={config} stats={stats} />
      <MetricSection title="Summary" metrics={summaryMetrics(stats)} />
      <MetricSection title="Risk & streaks" metrics={riskMetrics(stats)} />
    </>
  );
}
