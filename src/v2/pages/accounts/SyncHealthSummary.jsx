import { useEffect, useMemo, useState } from 'react';
import { LuCheck, LuCircleDashed, LuRefreshCw, LuShieldAlert, LuTriangleAlert } from 'react-icons/lu';
import { listInvestorCredentialsStatus } from '../../../api/investorSync';
import { formatSyncAgo } from '../../../lib/syncStatus';
import { SYNC_HEALTH_STATES, summarizeSyncHealth } from '../../../lib/syncHealth';
import GlassCard from '../../ui/GlassCard';
import './accounts.css';

const STATE_COPY = {
  [SYNC_HEALTH_STATES.healthy]: { label: 'Healthy', tone: 'good', icon: LuCheck },
  [SYNC_HEALTH_STATES.stale]: { label: 'Stale', tone: 'warn', icon: LuTriangleAlert },
  [SYNC_HEALTH_STATES.retrying]: { label: 'Retrying', tone: 'warn', icon: LuRefreshCw },
  [SYNC_HEALTH_STATES.failed]: { label: 'Failed', tone: 'bad', icon: LuShieldAlert },
  [SYNC_HEALTH_STATES.never]: { label: 'Not synced', tone: 'muted', icon: LuCircleDashed },
  [SYNC_HEALTH_STATES.disconnected]: { label: 'Not connected', tone: 'muted', icon: LuCircleDashed },
};

function healthSentence(counts) {
  const issues = [
    counts.failed && `${counts.failed} failed`,
    counts.stale && `${counts.stale} stale`,
    counts.retrying && `${counts.retrying} retrying`,
    counts.never && `${counts.never} not synced`,
    counts.disconnected && `${counts.disconnected} not connected`,
  ].filter(Boolean);
  return issues.length ? issues.join(' · ') : 'All connected accounts are up to date';
}

export default function SyncHealthSummary({ accounts, refreshKey = 0, onOpenAccount }) {
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const accountKey = useMemo(() => accounts.map((account) => account.id).join(','), [accounts]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listInvestorCredentialsStatus()
      .then((rows) => {
        if (!cancelled) setStatuses(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setStatuses([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [accountKey, refreshKey]);

  const summary = useMemo(() => summarizeSyncHealth(accounts, statuses), [accounts, statuses]);
  if (!accounts.length) return null;

  return (
    <GlassCard className="sh-card" aria-busy={loading || undefined}>
      <div className="sh-head">
        <div>
          <p className="sh-eyebrow">Data reliability</p>
          <h3 className="sh-title">Sync health</h3>
          <p className="sh-sub">{loading ? 'Checking account sync status…' : healthSentence(summary.counts)}</p>
        </div>
        <span className="sh-total">{summary.total} account{summary.total === 1 ? '' : 's'}</span>
      </div>

      <div className="sh-list">
        {summary.rows.map(({ account, status, state }) => {
          const copy = STATE_COPY[state];
          const Icon = copy.icon;
          const when = status?.last_synced_at ? formatSyncAgo(status.last_synced_at) : null;
          return (
            <button
              key={account.id}
              type="button"
              className="sh-row"
              onClick={() => onOpenAccount?.(account.id)}
              disabled={!onOpenAccount}
            >
              <span className="sh-row__name">{account.name}</span>
              <span className={`sh-status sh-status--${copy.tone}`}>
                <Icon aria-hidden="true" />
                {copy.label}
                {when ? <span className="sh-status__when">· {when}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}
