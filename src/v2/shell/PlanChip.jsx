import { Link } from 'react-router-dom';
import { useEntitlements } from '../../context/EntitlementsContext';
import { V2_BASE } from '../../lib/basePath';
import { V2_DASHBOARD } from './nav';

/** Top-bar plan label: "Basic · Upgrade" links to pricing; paid plans link to the Settings plan card. */
export default function PlanChip() {
  const { entitlements, loading } = useEntitlements();
  if (loading || !entitlements.managed || entitlements.locked) return null;
  const free = entitlements.planKey === 'basic';
  return (
    <Link
      className={`v2-planchip${free ? ' v2-planchip--free' : ''}`}
      to={free ? `${V2_BASE}/pricing` : `${V2_DASHBOARD}/settings`}
      title={free ? 'Compare plans' : 'Your plan'}
    >
      <span className="v2-planchip__name">{entitlements.planName}</span>
      {free ? <span className="v2-planchip__cta">Upgrade</span> : null}
    </Link>
  );
}
