import { useEntitlements } from '../../context/EntitlementsContext';

/**
 * Shows children only when the plan has `feature`; otherwise `fallback` (default: a short upgrade note).
 * Admins always pass. Billing is not built yet, so the note points people to the team.
 */
export default function Gate({ feature, fallback, children }) {
  const { can, loading } = useEntitlements();
  if (loading) return null;
  if (can(feature)) return children;
  if (fallback !== undefined) return fallback;
  return (
    <p className="v2-empty" role="status">
      This is part of a higher plan. Contact us to upgrade.
    </p>
  );
}
