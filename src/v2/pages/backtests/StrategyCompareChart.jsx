import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import { fmtPnlStrict } from '../../../lib/format';
import { withAlpha } from '../../lib/chartTheme';
import useChartTokens from '../../lib/useChartTokens';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';

function compareChartConfig({ labels, series, tokens }) {
  const tick = { color: tokens.muted, font: { family: tokens.font, size: 11 } };
  return {
    type: 'line',
    data: {
      labels,
      datasets: series.map((s) => ({
        label: s.name,
        data: s.values,
        borderColor: s.color,
        borderWidth: 2,
        backgroundColor: withAlpha(s.color, 0.06),
        fill: false,
        tension: 0.3,
        pointRadius: labels.length <= 4 ? 3 : 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: s.color,
        pointHoverBorderColor: tokens.surface,
        pointHoverBorderWidth: 2,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: {
            color: tokens.text,
            boxWidth: 10,
            boxHeight: 10,
            padding: 14,
            font: { family: tokens.font, size: 12, weight: '600' },
            usePointStyle: true,
            pointStyle: 'circle',
          },
        },
        tooltip: {
          backgroundColor: tokens.surface,
          titleColor: tokens.muted,
          bodyColor: tokens.text,
          borderColor: tokens.line,
          borderWidth: 1,
          padding: 10,
          cornerRadius: 10,
          titleFont: { family: tokens.font, size: 11 },
          bodyFont: { family: tokens.mono, size: 12, weight: '600' },
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${fmtPnlStrict(ctx.raw, 'usd', { group: true })}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { ...tick, maxTicksLimit: 8, maxRotation: 0 },
          grid: { display: false },
          border: { display: false },
        },
        y: {
          ticks: {
            ...tick,
            maxTicksLimit: 6,
            callback: (v) => fmtPnlStrict(v, 'usd'),
          },
          grid: { color: tokens.line },
          border: { display: false },
        },
      },
    },
  };
}

/** Overlay cumulative PnL for every uploaded strategy (USD). */
export default function StrategyCompareChart({ labels, series, loading, error, uploadedCount }) {
  const canvasRef = useRef(null);
  const tokens = useChartTokens();
  const empty = !loading && series.length === 0;

  useEffect(() => {
    if (!canvasRef.current || series.length === 0 || labels.length === 0) return undefined;
    const chart = new Chart(canvasRef.current, compareChartConfig({ labels, series, tokens }));
    return () => chart.destroy();
  }, [labels, series, tokens]);

  let body;
  if (loading) {
    body = <Skeleton height={260} />;
  } else if (error) {
    body = <p className="v2-dim bt-error">{error}</p>;
  } else if (empty) {
    body = (
      <p className="v2-dim">
        {uploadedCount > 0
          ? 'Equity days are still loading or missing for these strategies.'
          : 'Upload MT5 reports to compare equity curves across strategies.'}
      </p>
    );
  } else {
    body = (
      <div className="bt-compare__canvas">
        <canvas ref={canvasRef} aria-label="Strategy equity comparison" />
      </div>
    );
  }

  return (
    <GlassCard
      className="bt-compare"
      title="Equity comparison"
      actions={series.length > 0 ? (
        <span className="v2-dim bt-compare__meta">
          {`${series.length} strateg${series.length === 1 ? 'y' : 'ies'} · cumulative PnL (USD)`}
        </span>
      ) : null}
    >
      {body}
    </GlassCard>
  );
}
