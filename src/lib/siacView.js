/**
 * What the SIAC eligibility panel, the rule checklist and the Overview summary show.
 * Classic and v2 both render from these.
 */
import { normalizeRiskTrack, riskTrackLabel } from './accounts.js';
import { evaluateRiskEligibility } from './riskEligibility.js';
import {
  RULE_COPY,
  SIAC_STATUS_LABELS,
  formatRuleActual,
  formatRuleLimit,
  hasPersistedRiskSnapshot,
  needsRiskRefresh,
  resolveSiacStatus,
  rulesFromPersisted,
} from './siacEligibilityUi.js';

/** Flip to true to show SIAC eligibility UI (overview, account detail, leaderboard, admin, landing). */
export const SIAC_ENABLED = false;

export const SIAC_COPY = Object.freeze({
  unconfigured: 'Choose Master or EA to auto-check eligibility from this account\'s journal history.',
  refreshing: 'Refreshing…',
  footnote: 'Auto-checked from journal history. Operational EA controls are not verified in v1.',
  noAccounts: 'Add a trading account to track Master / EA eligibility.',
  refreshFailed: 'Could not refresh eligibility.',
  trackFailed: 'Could not update risk track.',
});

/** A known status key ('unconfigured' for anything else). */
export function siacStatusKey(status) {
  return SIAC_STATUS_LABELS[status] ? status : 'unconfigured';
}

/** Badge for a status. Only "Eligible" carries a tone: the accent. */
export function siacStatusBadge(status) {
  const key = siacStatusKey(status);
  return { label: SIAC_STATUS_LABELS[key], tone: key === 'eligible' ? 'accent' : 'neutral' };
}

/**
 * `{ status, rules, awaitingMetrics }` for one account. Without trades it reads the snapshot
 * the server stored (awaitingMetrics until there is one); with trades it evaluates them.
 */
export function siacEligibilityView({ account, trades = [], daily, maxDd = 0, config }) {
  const track = normalizeRiskTrack(account?.risk_track);
  if (!track) return { status: 'unconfigured', rules: [], awaitingMetrics: false };
  const status = resolveSiacStatus(account);
  if (!trades?.length) {
    if (hasPersistedRiskSnapshot(account)) {
      return { status, rules: rulesFromPersisted(account, track, config), awaitingMetrics: false };
    }
    return { status, rules: [], awaitingMetrics: true };
  }
  const evaluation = evaluateRiskEligibility({ account, trades, daily, maxDd, config });
  return { status, rules: evaluation.rules, awaitingMetrics: false };
}

/** Checklist rows: `{ id, title, met, actual, limit }` with the values formatted. */
export function siacRuleRows(rules, labels) {
  return (rules || []).map((rule) => ({
    id: rule.id,
    title: rule.label || (labels && labels[rule.id]) || RULE_COPY[rule.id] || rule.id,
    met: rule.pass === true,
    actual: formatRuleActual(rule.id, rule.actual, undefined, rule),
    limit: formatRuleLimit(rule.id, rule.limit, undefined, rule),
  }));
}

export function siacRuleCounts(rows) {
  const passed = rows.filter((row) => row.met).length;
  return { passed, open: rows.length - passed };
}

/**
 * The risk_track to save for a picker value ('' clears it), or undefined when it would not
 * change anything.
 */
export function nextRiskTrack(value, account) {
  const next = value === '' || value == null ? null : normalizeRiskTrack(value);
  return next === normalizeRiskTrack(account?.risk_track) ? undefined : next;
}

export function riskTrackToast(track) {
  return track ? `Risk track set to ${riskTrackLabel(track)}` : 'Risk track cleared';
}

/** Portfolio list: accounts by name, each with its status and track label. */
export function siacPortfolioRows(accounts) {
  return [...(accounts || [])]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
    .map((account) => ({ account, status: resolveSiacStatus(account), track: riskTrackLabel(account.risk_track) }));
}

/** Accounts whose stored eligibility must be computed first. */
export function siacRefreshTargets(accounts) {
  return (accounts || []).filter((a) => a && needsRiskRefresh(a));
}

/** Changes when an account in view is added, removed, re-tracked or re-checked. */
export function siacRefreshKey(accounts) {
  return (accounts || [])
    .filter(Boolean)
    .map((a) => `${a.id}:${a.risk_track || ''}:${a.risk_checked_at || ''}`)
    .join('|');
}
