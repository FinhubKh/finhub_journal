import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { latestReadyDebrief } from '../../../api/coach';
import { gradeTone, periodLabel } from '../../../lib/coachView';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';

/** Latest coach debrief for the account; renders nothing until there is one. */
export default function CoachCard({ accountId }) {
  // Kept with the account it was loaded for, so a switch never shows the previous account's debrief.
  const [found, setFound] = useState({ accountId: null, debrief: null });

  useEffect(() => {
    if (!accountId) return undefined;
    let alive = true;
    latestReadyDebrief(accountId)
      .then((debrief) => alive && setFound({ accountId, debrief }))
      .catch(() => {});
    return () => { alive = false; };
  }, [accountId]);

  const debrief = found.accountId === accountId ? found.debrief : null;
  if (!debrief) return null;
  const c = debrief.content || {};
  return (
    <GlassCard
      className="ov-coach"
      title={`Coach · ${periodLabel(debrief)}`}
      actions={debrief.grade ? <Badge tone={gradeTone(debrief.grade)}>Grade {debrief.grade}</Badge> : null}
    >
      <p className="ov-coach__headline">{c.headline}</p>
      <p className="ov-coach__focus"><span>Focus next:</span> {c.focus_next}</p>
      <Link className="ov-coach__link" to={`${V2_DASHBOARD}/coach`}>Open coach →</Link>
    </GlassCard>
  );
}
