import { describe, expect, it } from 'vitest';
import { DEFAULT_OVERVIEW_TAB, OVERVIEW_TABS, isOverviewTab, overviewTabFromParam } from './overviewTabs.js';

describe('overviewTabs', () => {
  it('has Overview, Heatmap and Calendar in that order', () => {
    expect(OVERVIEW_TABS.map((t) => t.id)).toEqual(['overview', 'heatmap', 'calendar']);
  });

  it('maps a ?view= value to a tab, falling back to Overview', () => {
    expect(overviewTabFromParam('calendar')).toBe('calendar');
    expect(overviewTabFromParam('heatmap')).toBe('heatmap');
    expect(overviewTabFromParam('nope')).toBe(DEFAULT_OVERVIEW_TAB);
    expect(overviewTabFromParam(null)).toBe(DEFAULT_OVERVIEW_TAB);
    expect(isOverviewTab('overview')).toBe(true);
    expect(isOverviewTab('log')).toBe(false);
  });
});
