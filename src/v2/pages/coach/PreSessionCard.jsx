import { useEffect, useState } from 'react';
import { getPreSessionBrief } from '../../../api/coach';
import { formatSignedUsd, periodLabel } from '../../../lib/coachView';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';

/** Compact Pre-Session Game Plan: pinned focus rule, today's weekday edge, tilt guard, and news blackouts. */
export default function PreSessionCard({ accountId }) {
  const [state, setState] = useState({ accountId: null, brief: null });

  useEffect(() => {
    if (!accountId) return undefined;
    let alive = true;
    getPreSessionBrief(accountId)
      .then((brief) => alive && setState({ accountId, brief }))
      .catch(() => alive && setState({ accountId, brief: null }));
    return () => { alive = false; };
  }, [accountId]);

  const brief = state.accountId === accountId ? state.brief : null;
  if (!brief) return null;

  const wd = brief.weekday_edge;
  const wdTone = wd?.verdict === 'strong' ? 'good' : wd?.verdict === 'weak' ? 'bad' : 'neutral';
  const streak = brief.current_streak;
  const hasBlackouts = Array.isArray(brief.news_blackouts) && brief.news_blackouts.length > 0;

  return (
    <GlassCard
      className="co-presession"
      title={`Pre-session game plan · ${brief.weekday}`}
      actions={brief.tilt_caution
        ? <Badge tone="warn">Tilt caution · {streak.count}L streak</Badge>
        : (streak?.type === 'win' && streak.count >= 2 ? <Badge tone="good">{streak.count}W streak</Badge> : null)}
    >
      <div className="co-body">
        {brief.active_focus ? (
          <div className="co-focus">
            <p className="co-sec__title">
              Active session rule
              {brief.active_focus_from
                ? ` · from ${periodLabel({ kind: 'daily', period_start: brief.active_focus_from, period_end: brief.active_focus_from })}`
                : ''}
            </p>
            <p className="co-focus__text">{brief.active_focus}</p>
          </div>
        ) : null}

        <div className="co-presession__grid">
          <div className="co-presession__box">
            <p className="co-sec__title">{brief.weekday} historical edge (90d)</p>
            {wd && wd.trades > 0 ? (
              <p className="co-presession__stat" data-tone={wdTone}>
                <strong>{formatSignedUsd(wd.pnl)}</strong>
                <span> · {wd.trades} trade{wd.trades === 1 ? '' : 's'} · {wd.win_rate.toFixed(1)}% WR</span>
              </p>
            ) : (
              <p className="co-presession__muted">No {brief.weekday} trades in the last 90 days yet.</p>
            )}
          </div>

          <div className="co-presession__box">
            <p className="co-sec__title">High-impact news blackouts (±15m)</p>
            {hasBlackouts ? (
              <ul className="co-news-list">
                {brief.news_blackouts.map((ev) => (
                  <li key={`${ev.starts_at}:${ev.title}`}>
                    <span className="co-news-time">{ev.blackout_window}</span>
                    <span className="co-news-ccy">{ev.currency}</span>
                    <span className="co-news-title">{ev.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="co-presession__muted">
                No high-impact {brief.watched_currencies?.join('/') || 'USD'} releases today.
              </p>
            )}
          </div>
        </div>

        {brief.tilt_caution ? (
          <p className="co-presession__warn" role="status">
            Coming off {streak.count} consecutive losses — keep position size fixed and step away if your daily stop is hit.
          </p>
        ) : null}
      </div>
    </GlassCard>
  );
}
