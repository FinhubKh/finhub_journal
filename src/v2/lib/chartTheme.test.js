import { describe, expect, it } from 'vitest';
import {
  CHART_TOKEN_DEFAULTS,
  CHART_TOKEN_VARS,
  chartTokensFrom,
  drawdownSegmentColor,
  equityChartConfig,
  withAlpha,
} from './chartTheme.js';

const TOKENS = {
  text: '#f2f3f7',
  muted: '#9aa0b0',
  line: '#ffffff1a',
  accent: '#34d399',
  good: '#7ee0a1',
  bad: '#ff8a7a',
  surface: '#1c1d25',
  font: 'Urbanist, sans-serif',
  mono: 'JetBrains Mono, monospace',
};

describe('chartTokensFrom', () => {
  it('reads every token var and trims whitespace', () => {
    const seen = [];
    const tokens = chartTokensFrom((name) => {
      seen.push(name);
      return `  value-of${name}  `;
    });
    expect(seen.sort()).toEqual(Object.values(CHART_TOKEN_VARS).sort());
    expect(tokens.accent).toBe('value-of--accent');
  });

  it('falls back to the dark-theme default when a var is missing', () => {
    const tokens = chartTokensFrom(() => undefined);
    expect(tokens.bad).toBe('#ff8a7a');
    expect(tokens).toEqual(CHART_TOKEN_DEFAULTS);
  });

  it('falls back to the default when a var is blank, and keeps vars that are set', () => {
    const tokens = chartTokensFrom((name) => (name === '--accent' ? '#0f9f6e' : '   '));
    expect(tokens.accent).toBe('#0f9f6e');
    expect(tokens.text).toBe('#f2f3f7');
    expect(tokens.mono).toBe('"JetBrains Mono", ui-monospace, monospace');
  });

  it('has a default for every token', () => {
    expect(Object.keys(CHART_TOKEN_DEFAULTS).sort()).toEqual(Object.keys(CHART_TOKEN_VARS).sort());
  });
});

describe('withAlpha', () => {
  it('converts 6-digit hex', () => {
    expect(withAlpha('#0f9f6e', 0.1)).toBe('rgba(15, 159, 110, 0.1)');
  });

  it('converts 3-digit hex', () => {
    expect(withAlpha('#abc', 0.5)).toBe('rgba(170, 187, 204, 0.5)');
  });

  it('replaces the alpha of 8-digit hex', () => {
    expect(withAlpha('#ffffff1a', 0.3)).toBe('rgba(255, 255, 255, 0.3)');
  });

  it('returns non-hex colours unchanged', () => {
    expect(withAlpha('red', 0.2)).toBe('red');
  });
});

describe('drawdownSegmentColor', () => {
  const values = [0, 100, 80, 120];
  const peaks = [0, 100, 100, 120];

  it('colours segments ending below the running peak', () => {
    expect(drawdownSegmentColor({ p1DataIndex: 2 }, values, peaks, 'BAD')).toBe('BAD');
  });

  it('leaves segments at a new peak to the default colour', () => {
    expect(drawdownSegmentColor({ p1DataIndex: 3 }, values, peaks, 'BAD')).toBeUndefined();
  });

  it('ignores the first point', () => {
    expect(drawdownSegmentColor({ p1DataIndex: 0 }, values, peaks, 'BAD')).toBeUndefined();
  });
});

describe('equityChartConfig', () => {
  const base = {
    labels: ['Start', '1 Mar', '2 Mar', '3 Mar', '4 Mar'],
    values: [0, 10, 5, 20, 30],
    peaks: [0, 10, 10, 20, 30],
    tokens: TOKENS,
    formatValue: (v) => `$${v}`,
  };

  it('builds a filled line chart in the accent colour for positive series', () => {
    const cfg = equityChartConfig(base);
    const ds = cfg.data.datasets[0];
    expect(cfg.type).toBe('line');
    expect(cfg.data.labels).toBe(base.labels);
    expect(ds.data).toBe(base.values);
    expect(ds.borderColor).toBe(TOKENS.accent);
    expect(ds.pointHoverBackgroundColor).toBe(TOKENS.accent);
    expect(typeof ds.backgroundColor).toBe('function');
    expect(ds.backgroundColor({ chart: {} })).toBe('rgba(52, 211, 153, 0.14)');
    expect(ds.fill).toBe(true);
  });

  it('uses the bad tone for border, hover dot, and fill when ending underwater', () => {
    const stops = [];
    const mockGrad = { addColorStop: (pos, color) => stops.push([pos, color]) };
    const cfg = equityChartConfig({
      ...base,
      values: [0, -100, -500, -1200, -1997.13],
      peaks: [0, 0, 0, 0, 0],
    });
    const ds = cfg.data.datasets[0];
    expect(ds.borderColor).toBe(TOKENS.bad);
    expect(ds.pointHoverBackgroundColor).toBe(TOKENS.bad);
    expect(ds.backgroundColor({ chart: {} })).toBe('rgba(255, 138, 122, 0.14)');
    const grad = ds.backgroundColor({
      chart: {
        chartArea: { top: 0, bottom: 200 },
        ctx: { createLinearGradient: () => mockGrad },
      },
    });
    expect(grad).toBe(mockGrad);
    expect(stops).toEqual([
      [0, 'rgba(255, 138, 122, 0.02)'],
      [1, 'rgba(255, 138, 122, 0.24)'],
    ]);
  });

  it('hides points on long series and shows them on short ones', () => {
    expect(equityChartConfig(base).data.datasets[0].pointRadius).toBe(0);
    expect(equityChartConfig({ ...base, labels: ['Start', '1 Mar'] }).data.datasets[0].pointRadius).toBe(4);
  });

  it('wires the drawdown colour and value formatter', () => {
    const cfg = equityChartConfig(base);
    expect(cfg.data.datasets[0].segment.borderColor({ p1DataIndex: 2 })).toBe(TOKENS.bad);
    expect(cfg.options.scales.y.ticks.callback(12)).toBe('$12');
    expect(cfg.options.plugins.tooltip.callbacks.label({ raw: 7 })).toBe('$7');
  });

  it('uses theme colours for axes, grid and tooltip', () => {
    const cfg = equityChartConfig(base);
    expect(cfg.options.scales.x.ticks.color).toBe(TOKENS.muted);
    expect(cfg.options.scales.y.grid.color).toBe(TOKENS.line);
    expect(cfg.options.plugins.tooltip.backgroundColor).toBe(TOKENS.surface);
    expect(cfg.options.plugins.tooltip.bodyColor).toBe(TOKENS.text);
  });
});
