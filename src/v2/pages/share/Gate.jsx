import { Link } from 'react-router-dom';
import { LuLock } from 'react-icons/lu';
import { V2_BASE } from '../../../lib/basePath';
import { gateHeadline } from '../../../lib/shareView';

/** Sign-up prompt laid over a blurred, data-free placeholder. */
export default function Gate({ feature, tradeCount, ownerName }) {
  return (
    <div className="sh-gate-wrap">
      <div className="sh-gate" role="note">
        <div className="sh-gate__main">
          <span className="sh-gate__icon" aria-hidden="true"><LuLock /></span>
          <div>
            <p className="sh-gate__title">{gateHeadline({ feature, tradeCount, ownerName })}</p>
            <p className="v2-dim">Create a free account to view full trades &amp; daily P&amp;L.</p>
            <p className="sh-gate__free">Free · No credit card required</p>
          </div>
        </div>
        <div className="sh-gate__actions">
          <Link className="v2-btn v2-btn--ghost" to={`${V2_BASE}/login`}>Sign in</Link>
          <Link className="v2-btn v2-btn--primary" to={`${V2_BASE}/login?mode=signup`}>Create free account →</Link>
        </div>
      </div>
    </div>
  );
}
