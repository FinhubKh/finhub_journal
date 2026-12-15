/** The views of the Overview page: the cards, a monthly heatmap, and the trading calendar. */
export const OVERVIEW_TABS = Object.freeze([
  { id: 'overview', label: 'Overview' },
  { id: 'heatmap', label: 'Heatmap' },
  { id: 'calendar', label: 'Calendar' },
]);

export const DEFAULT_OVERVIEW_TAB = 'overview';

export function isOverviewTab(id) {
  return OVERVIEW_TABS.some((t) => t.id === id);
}

/** `?view=` value -> a known tab id (anything else is the default). */
export function overviewTabFromParam(value) {
  return isOverviewTab(value) ? value : DEFAULT_OVERVIEW_TAB;
}
