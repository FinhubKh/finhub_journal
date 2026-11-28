import { useEffect, useId, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { LuPlus, LuRotateCcw, LuSave } from 'react-icons/lu';
import { useGrowthSchedule } from '../../../hooks/useGrowthSchedule';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import {
  FREQUENCY_OPTIONS,
  MAX_PERIODS,
  PRESET_BUTTONS,
  SLIDER_MAX_PERIODS,
  balanceTooltip,
  compactMoneyTick,
  formatPct,
  formatRiskInput,
  periodUnit,
  scheduleLabels,
  tierRates,
} from '../../../lib/compounding/growthSchedule';
import { lineChartConfig } from '../../lib/lineChart';
import useChartTokens from '../../lib/useChartTokens';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';
import Kpi from '../../ui/Kpi';
import Select from '../../ui/Select';
import Table from '../../ui/Table';
import './simulator.css';

const HORIZON_STEPS = [-10, -1, 1, 10];

function GrowthChart({ labels, values, label }) {
  const tokens = useChartTokens();
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const chart = new Chart(canvasRef.current, lineChartConfig({
      labels,
      values,
      tokens,
      points: false,
      maxXTicks: 10,
      formatValue: balanceTooltip,
      formatTick: compactMoneyTick,
    }));
    return () => chart.destroy();
  }, [labels, values, tokens]);

  return <canvas ref={canvasRef} role="img" aria-label={label} />;
}

/**
 * One period's risk per trade. Every keystroke updates the schedule (and the rest of its block
 * of 10), but while the field has focus it keeps the typed text instead of the formatted value.
 */
function RiskInput({ row, unit, onChange }) {
  const [draft, setDraft] = useState(null);
  return (
    <span className="gs-risk">
      <span aria-hidden="true">$</span>
      <Input
        type="number"
        step="any"
        min="0"
        inputMode="decimal"
        className="gs-cell gs-cell--risk num"
        data-overridden={row.isOverridden || undefined}
        aria-label={`${unit.long} ${row.period} risk per trade ($)`}
        value={draft ?? formatRiskInput(row.riskPerTrade)}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(row.period, e.target.value);
        }}
        onBlur={() => setDraft(null)}
      />
    </span>
  );
}

function TierRow({ tier, index, unit, canRemove, onUpdate, onRemove }) {
  const stage = `Stage ${index + 1}`;
  const rates = tierRates(tier);
  const cell = (field, label, extra = {}) => (
    <Input
      type="number"
      inputMode="decimal"
      min="1"
      className="gs-cell num"
      aria-label={`${stage} ${label}`}
      value={tier[field]}
      onChange={(e) => onUpdate(tier.id, field, e.target.value)}
      {...extra}
    />
  );
  return (
    <tr>
      <td className="gs-stage">{stage}</td>
      <td>{cell('from', `from ${unit.long.toLowerCase()}`)}</td>
      <td>{cell('to', `to ${unit.long.toLowerCase()}`)}</td>
      <td className="is-num">{cell('lossCushion', 'loss cushion')}</td>
      <td className="is-num">{rates.riskPct.toFixed(2)}%</td>
      <td className="is-num">
        <span className="gs-rr">
          <span aria-hidden="true">1:</span>
          {cell('rr', 'RR ratio (1 : x)', { min: '0.1', step: '0.1' })}
        </span>
      </td>
      <td className="is-num" data-tone="good">{rates.returnPct.toFixed(2)}%</td>
      <td className="gs-c">
        {canRemove ? (
          <Button variant="danger" className="gs-remove" aria-label={`Remove ${stage}`} onClick={() => onRemove(tier.id)}>
            Remove
          </Button>
        ) : null}
      </td>
    </tr>
  );
}

/** Native v2 GrowthScheduleSimulator: the loss-buffer growth model and its schedule. */
export default function GrowthSimulator({ onCreatePlanFromSimulation }) {
  const g = useGrowthSchedule();
  const { simulation } = g;
  const unit = periodUnit(g.frequency);
  const labels = scheduleLabels(simulation, g.frequency);
  const horizonId = useId();

  return (
    <div className="gs">
      <header className="gs-head">
        <div>
          <h3 className="gs-head__title">Risk de-escalation simulator</h3>
          <p className="v2-dim">
            Risk = Capital / Loss Buffer. Scale up your loss cushion as capital grows to protect your account.
          </p>
        </div>
        {onCreatePlanFromSimulation ? (
          <Button variant="primary" onClick={() => onCreatePlanFromSimulation(g.planData())}>
            <LuSave aria-hidden="true" />
            Save as plan
          </Button>
        ) : null}
      </header>

      <div className="gs-presets" role="group" aria-label="Presets">
        <span className="gs-presets__label" aria-hidden="true">Presets</span>
        {PRESET_BUTTONS.map((p) => (
          <Button key={p.key} onClick={() => g.applyPreset(p.key)}>{p.label}</Button>
        ))}
      </div>

      <div className="gs-top">
        <GlassCard className="gs-params" title="Global parameters">
          <Field label="Starting capital ($)">
            <Input
              type="number"
              min="1"
              step="10"
              inputMode="decimal"
              className="num"
              value={g.capital}
              onChange={(e) => g.setCapital(e.target.value)}
            />
          </Field>
          <Field label="Frequency">
            <Select value={g.frequency} onChange={(e) => g.setFrequency(e.target.value)} options={FREQUENCY_OPTIONS} />
          </Field>
          <div className="gs-horizon">
            <div className="gs-horizon__head">
              <label className="v2-field__label" htmlFor={horizonId}>Time horizon</label>
              <span className="gs-horizon__num">
                <Input
                  id={horizonId}
                  type="number"
                  min="1"
                  max={MAX_PERIODS}
                  inputMode="numeric"
                  className="gs-cell num"
                  value={g.timeHorizon}
                  onChange={(e) => g.setTimeHorizon(e.target.value)}
                />
                <span>{unit.plural}</span>
              </span>
            </div>
            <input
              type="range"
              className="gs-range"
              min="1"
              max={SLIDER_MAX_PERIODS}
              step="1"
              aria-label={`Time horizon (${unit.plural})`}
              value={g.timeHorizon}
              onChange={(e) => g.setTimeHorizon(e.target.value)}
            />
            <div className="gs-steps">
              {HORIZON_STEPS.map((d) => (
                <Button
                  key={d}
                  className="gs-step num"
                  aria-label={`${d > 0 ? 'Add' : 'Subtract'} ${Math.abs(d)} ${Math.abs(d) === 1 ? unit.long.toLowerCase() : unit.plural}`}
                  onClick={() => g.stepTimeHorizon(d)}
                >
                  {d > 0 ? `+${d}` : d}
                </Button>
              ))}
            </div>
          </div>
        </GlassCard>

        <div className="gs-right">
          <div className="gs-hud">
            <Kpi label={labels.finalBalance} value={formatMoney(simulation.finalBalance)} />
            <Kpi label="Total return" value={labels.totalReturn} tone="good" />
          </div>
          <GlassCard
            className="gs-chart"
            title="Loss-buffer growth trajectory"
            actions={<Badge tone="accent">{labels.periods}</Badge>}
          >
            <div className="gs-chart__canvas">
              <GrowthChart
                labels={simulation.chartLabels}
                values={simulation.chartData}
                label={`Account balance over ${labels.periods}, ending at ${formatMoney(simulation.finalBalance)}`}
              />
            </div>
          </GlassCard>
        </div>
      </div>

      <GlassCard className="gs-card">
        <header className="gs-card__head">
          <div>
            <h3 className="v2-card__title">Loss cushion tiers (consecutive losses to blow capital)</h3>
            <p className="v2-dim">Max consecutive losing trades to blow account</p>
          </div>
          <Button onClick={g.addTier}>
            <LuPlus aria-hidden="true" />
            Add stage tier
          </Button>
        </header>
        <Table label="Loss cushion tiers" minWidth={820}>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">From {unit.short}</th>
              <th scope="col">To {unit.short}</th>
              <th scope="col" className="is-num">Loss cushion (losses to blow)</th>
              <th scope="col" className="is-num">Risk % / trade</th>
              <th scope="col" className="is-num">RR ratio</th>
              <th scope="col" className="is-num">Target return % / win</th>
              <th scope="col" className="gs-c">Action</th>
            </tr>
          </thead>
          <tbody>
            {g.tiers.map((t, idx) => (
              <TierRow
                key={t.id}
                tier={t}
                index={idx}
                unit={unit}
                canRemove={g.tiers.length > 1}
                onUpdate={g.updateTier}
                onRemove={g.removeTier}
              />
            ))}
          </tbody>
        </Table>
      </GlassCard>

      <GlassCard className="gs-card gs-schedule">
        <header className="gs-card__head">
          <div>
            <h3 className="v2-card__title">Detailed growth schedule</h3>
            <p className="v2-dim">Risk management made easy</p>
          </div>
          {g.hasOverrides ? (
            <Button className="gs-reset" onClick={g.clearOverrides}>
              <LuRotateCcw aria-hidden="true" />
              Reset risk overrides
            </Button>
          ) : null}
        </header>
        <Table label="Detailed growth schedule" minWidth={900}>
          <thead>
            <tr>
              <th scope="col">{unit.long}</th>
              <th scope="col" className="is-num">Start cap</th>
              <th scope="col" className="gs-c">Loss cushion</th>
              <th scope="col" className="gs-c">Risk / trade ($)</th>
              <th scope="col" className="gs-c">RR</th>
              <th scope="col" className="is-num">Target profit</th>
              <th scope="col" className="is-num">Target return %</th>
              <th scope="col" className="is-num">End balance</th>
            </tr>
          </thead>
          <tbody>
            {simulation.rows.map((row) => (
              <tr key={row.period}>
                <td className="num gs-faint">{row.period}</td>
                <td className="is-num">{formatMoney(row.startCap)}</td>
                <td className="gs-c num">{row.lossCushion}</td>
                <td className="gs-c"><RiskInput row={row} unit={unit} onChange={g.setRisk} /></td>
                <td className="gs-c num">{row.rrRatio}</td>
                <td className="is-num" data-tone="good">+{formatMoney(row.targetProfit)}</td>
                <td className="is-num">{formatPct(row.targetReturnPct)}%</td>
                <td className="is-num gs-strong">{formatMoney(row.endBalance)}</td>
              </tr>
            ))}
            <tr className="gs-end">
              <td colSpan={8}>End of schedule simulation</td>
            </tr>
          </tbody>
        </Table>
      </GlassCard>
    </div>
  );
}
