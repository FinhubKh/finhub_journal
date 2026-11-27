import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import { lineChartConfig } from '../../lib/lineChart';
import GlassCard from '../../ui/GlassCard';

const money = (v) => formatMoney(Number(v));
const compact = (v) => formatMoney(Number(v), { compact: true });

/** One analytics line chart. `tokens` come from useChartTokens in the parent. */
export default function PlanLineChart({ title, labels, values, tokens, colorKey = 'accent', emptyMessage }) {
  const canvasRef = useRef(null);
  const empty = labels.length === 0;

  useEffect(() => {
    if (empty || !canvasRef.current) return undefined;
    const chart = new Chart(canvasRef.current, lineChartConfig({
      labels,
      values,
      tokens,
      colorKey,
      formatValue: money,
      formatTick: compact,
    }));
    return () => chart.destroy();
  }, [empty, labels, values, tokens, colorKey]);

  return (
    <GlassCard className="pv-chart" title={title}>
      {empty ? (
        <p className="v2-empty">{emptyMessage}</p>
      ) : (
        <div className="pv-chart__canvas">
          <canvas ref={canvasRef} role="img" aria-label={`${title} chart`} />
        </div>
      )}
    </GlassCard>
  );
}
