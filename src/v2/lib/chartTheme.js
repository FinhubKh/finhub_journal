/** CSS custom properties (from src/v2/theme/tokens.css) that charts read. */
export const CHART_TOKEN_VARS = {
  text: '--text',
  muted: '--faint',
  line: '--line',
  accent: '--accent',
  good: '--good',
  bad: '--bad',
  surface: '--float',
  font: '--font',
  mono: '--mono',
};

/** Used when a var is unset or blank (dark theme), so a chart never gets an empty colour or font. */
export const CHART_TOKEN_DEFAULTS = {
  text: '#f2f3f7',
  muted: '#9aa0b0',
  line: '#ffffff1a',
  accent: '#34d399',
  good: '#7ee0a1',
  bad: '#ff8a7a',
  surface: '#1c1d25',
  font: 'Urbanist, system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

/** `getVar(name)` returns the raw custom-property value (e.g. from getComputedStyle). */
export function chartTokensFrom(getVar) {
  return Object.fromEntries(
    Object.entries(CHART_TOKEN_VARS).map(([key, name]) => [
      key,
      String(getVar(name) ?? '').trim() || CHART_TOKEN_DEFAULTS[key],
    ]),
  );
}

/** '#rgb' | '#rrggbb' | '#rrggbbaa' → 'rgba(r, g, b, alpha)'. Other colour strings pass through. */
export function withAlpha(color, alpha) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(color).trim());
  if (!hex) return color;
  let h = hex[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Chart.js segment colour: segments that end below the running peak are drawdown. */
export function drawdownSegmentColor(ctx, values, peaks, badColor) {
  const i = ctx.p1DataIndex;
  if (!i) return undefined;
  return values[i] < peaks[i] ? badColor : undefined;
}

/** Chart.js config for the cumulative equity line. */
export function equityChartConfig({ labels, values, peaks, tokens, formatValue }) {
  const tick = { color: tokens.muted, font: { family: tokens.font, size: 11 } };
  const startVal = values.length > 0 ? Number(values[0]) || 0 : 0;
  const endVal = values.length > 0 ? Number(values[values.length - 1]) || 0 : 0;
  const isNegative = values.length > 1 && endVal < startVal;
  const primaryColor = isNegative ? tokens.bad : tokens.accent;

  return {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: values,
        borderColor: primaryColor,
        borderWidth: 2.25,
        backgroundColor: (ctx) => {
          const area = ctx?.chart?.chartArea;
          if (!area) return withAlpha(primaryColor, 0.14);
          const grad = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
          if (isNegative) {
            grad.addColorStop(0, withAlpha(primaryColor, 0.02));
            grad.addColorStop(1, withAlpha(primaryColor, 0.24));
          } else {
            grad.addColorStop(0, withAlpha(primaryColor, 0.24));
            grad.addColorStop(1, withAlpha(primaryColor, 0.01));
          }
          return grad;
        },
        fill: true,
        tension: 0.35,
        pointRadius: labels.length <= 3 ? 4 : 0,
        pointBackgroundColor: primaryColor,
        pointBorderColor: tokens.surface,
        pointBorderWidth: 1.5,
        pointHoverRadius: 5.5,
        pointHoverBackgroundColor: primaryColor,
        pointHoverBorderColor: tokens.surface,
        pointHoverBorderWidth: 2,
        segment: {
          borderColor: (ctx) => drawdownSegmentColor(ctx, values, peaks, tokens.bad),
        },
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
          padding: 11,
          cornerRadius: 12,
          usePointStyle: true,
          boxWidth: 8,
          boxHeight: 8,
          boxPadding: 5,
          titleFont: { family: tokens.font, size: 11, weight: '600' },
          bodyFont: { family: tokens.font, size: 13, weight: '700' },
          callbacks: { label: (ctx) => formatValue(ctx.raw) },
        },
      },
      scales: {
        x: {
          ticks: { ...tick, maxTicksLimit: 7, maxRotation: 0 },
          grid: { display: false },
          border: { display: false },
        },
        y: {
          ticks: { ...tick, maxTicksLimit: 6, callback: (v) => formatValue(v) },
          grid: { color: tokens.line },
          border: { display: false },
        },
      },
    },
  };
}
