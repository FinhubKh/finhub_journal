import { Link } from 'react-router-dom';
import { LuArrowRight } from 'react-icons/lu';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { V2_BASE } from '../../../lib/basePath';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';

function limitText(value) {
  return value === null || value === undefined ? 'Unlimited' : String(value);
}

/** Settings: which plan the user is on and what it allows. Hidden until the tiers migration is live. */
export default function PlanCard() {
  const { entitlements: ent, limit } = useEntitlements();
  if (!ent.managed) return null;

  return (
    <GlassCard className="st-card" title="Plan">
      <div className="st-row">
        <div className="st-row__text">
          <p className="st-row__title">
            {ent.planName} <Badge tone="accent">{ent.isAdmin ? 'Admin: all features' : 'Current plan'}</Badge>
          </p>
          <p className="st-row__sub">
            {`Trading accounts: ${limitText(limit('accounts'))} · AI analyses per day: ${limitText(limit('ai_credits_per_day'))}`}
          </p>
        </div>
        <Link className="v2-btn v2-btn--ghost" to={`${V2_BASE}/pricing`}>
          Compare plans
          <LuArrowRight aria-hidden="true" />
        </Link>
      </div>
    </GlassCard>
  );
}
