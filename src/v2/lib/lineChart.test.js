import { describe, expect, it } from 'vitest';
import { lineChartConfig } from './lineChart.js';

const TOKENS = {
  text: '#f2f3f7',
  muted: '#9aa0b0',
  line: '#ffffff1a',
  accent: '#a78bfa',
  good: '#7ee0a1',
  bad: '#ff8a7a',
  surface: '#1c1d25',
  font: 'Urbanist, sans-serif',
  mono: 'JetBrains Mono, monospace',
};
const base = { labels: ['Start', '#1'], values: [100, 110], tokens: TOKENS, formatValue: (v) => `$${v}` };

describe('lineChartConfig', () => {
  it('draws an accent line with a soft fill', () => {
    const ds = lineChartConfig(base).data.datasets[0];
    expect(ds.data).toEqual([100, 110]);
    expect(ds.borderColor).toBe(TOKENS.accent);
    expect(ds.backgroundColor).toBe('rgba(167, 139, 250, 0.12)');
    expect(ds.pointRadius).toBe(2);
  });

  it('takes another token colour and can hide the points', () => {
    const ds = lineChartConfig({ ...base, colorKey: 'bad', points: false }).data.datasets[0];
    expect(ds.borderColor).toBe(TOKENS.bad);
    expect(ds.pointRadius).toBe(0);
    expect(lineChartConfig({ ...base, colorKey: 'nope' }).data.datasets[0].borderColor).toBe(TOKENS.accent);
  });

  it('formats the tooltip and the axis', () => {
    const cfg = lineChartConfig({ ...base, formatTick: (v) => `${v}!`, maxXTicks: 10 });
    expect(cfg.options.plugins.tooltip.callbacks.label({ raw: 7 })).toBe('$7');
    expect(cfg.options.scales.y.ticks.callback(12)).toBe('12!');
    expect(cfg.options.scales.x.ticks.maxTicksLimit).toBe(10);
    expect(lineChartConfig(base).options.scales.y.ticks.callback(12)).toBe('$12');
  });

  it('uses theme colours for axes, grid and tooltip', () => {
    const cfg = lineChartConfig(base);
    expect(cfg.options.scales.x.ticks.color).toBe(TOKENS.muted);
    expect(cfg.options.scales.y.grid.color).toBe(TOKENS.line);
    expect(cfg.options.plugins.tooltip.backgroundColor).toBe(TOKENS.surface);
    expect(cfg.options.plugins.tooltip.bodyColor).toBe(TOKENS.text);
  });
});
