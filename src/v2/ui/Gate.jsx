import { Link } from 'react-router-dom';
import { useEntitlements } from '../../context/EntitlementsContext';
import { V2_BASE } from '../../lib/basePath';

/**
 * Shows children only when the plan has `feature`; otherwise `fallback` (default: a short note linking to the plans).
 * Admins always pass.
 */
export default function Gate({ feature, fallback, children }) {
  const { can } = useEntitlements();
  if (can(feature)) return children;
  if (fallback !== undefined) return fallback;
  return (
    <div className="v2-empty" role="status">
      <p>This is part of a higher plan.</p>
      <Link className="v2-btn v2-btn--ghost" to={`${V2_BASE}/pricing`}>See plans</Link>
    </div>
  );
}
