import { normalizeRiskTrack } from './accounts.js';
import { RISK_RULE_IDS } from './riskEligibility.js';
import { asFailedList } from './siacEligibilityUi.js';

function trackPrefix(track) {
  return track === 'ea' ? 'EA' : 'Master';
}

/** SIAC status pill for one account: `{ tone, text }`, e.g. "Master · 2 open". */
export function riskStatusPillLabel(account) {
  const track = normalizeRiskTrack(account?.risk_track);
  if (!track) return { tone: 'unconfigured', text: 'Set track' };
  if (account?.risk_eligible === true) {
    return { tone: 'eligible', text: `${trackPrefix(track)} · Eligible` };
  }
  const failed = asFailedList(account?.risk_failed_rules);
  if (failed.includes(RISK_RULE_IDS.HISTORY)) {
    return { tone: 'needs_history', text: 'Building history' };
  }
  const n = failed.length;
  return {
    tone: 'not_eligible',
    text: n === 1 ? `${trackPrefix(track)} · 1 open` : `${trackPrefix(track)} · ${n} open`,
  };
}

/** "Master · 2 open" → ["Master", "2 open"]; text without " · " → [text, null]. */
export function splitPillText(text) {
  const parts = text.split(' · ');
  if (parts.length < 2) return [text, null];
  return [parts[0], parts.slice(1).join(' · ')];
}
