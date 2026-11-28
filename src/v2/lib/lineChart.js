import { withAlpha } from './chartTheme';

/**
 * Chart.js config for a single filled line in v2 colours (the compounding analytics and the
 * growth simulator). `tokens` come from useChartTokens; `colorKey` picks the line colour from them
 * ('accent' by default, 'bad' for drawdown). `formatValue` labels the tooltip, `formatTick` the
 * y axis (defaults to formatValue). `points: false` hides the dots until hover.
 */
export function lineChartConfig({
  labels,
  values,
  tokens,
  colorKey = 'accent',
  formatValue,
  formatTick = formatValue,
  points = true,
  maxXTicks = 7,
}) {
  const color = tokens[colorKey] || tokens.accent;
  const tick = { color: tokens.muted, font: { family: tokens.font, size: 11 } };
  return {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: values,
        borderColor: color,
        borderWidth: 2,
        backgroundColor: withAlpha(color, 0.12),
        fill: true,
        tension: 0.3,
        pointRadius: points ? 2 : 0,
        pointBackgroundColor: color,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: color,
        pointHoverBorderColor: tokens.surface,
        pointHoverBorderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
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
          callbacks: { label: (ctx) => formatValue(ctx.raw) },
        },
      },
      scales: {
        x: {
          ticks: { ...tick, maxTicksLimit: maxXTicks, maxRotation: 0 },
          grid: { display: false },
          border: { display: false },
        },
        y: {
          ticks: { ...tick, maxTicksLimit: 6, callback: (v) => formatTick(v) },
          grid: { color: tokens.line },
          border: { display: false },
        },
      },
    },
  };
}
