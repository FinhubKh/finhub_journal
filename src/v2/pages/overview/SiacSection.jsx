import SiacLogo from '../../../components/common/SiacLogo';
import PortfolioBreakdown from '../../../components/dashboard/PortfolioBreakdown';
import SiacSummaryCard from '../../../components/dashboard/SiacSummaryCard';
import RiskEligibilityPanel from '../../../components/settings/RiskEligibilityPanel';
import GlassCard from '../../ui/GlassCard';

/**
 * Single account: full SIAC eligibility. Portfolio: accounts list + per-account SIAC status.
 * Uses classic components (re-skinned) until the Accounts rebuild in phase 3.
 */
export default function SiacSection({
  sectionRef,
  isAccountView,
  account,
  accounts,
  daily,
  maxDd,
  onSelectAccount,
  onChanged,
}) {
  if (isAccountView) {
    return (
      <section ref={sectionRef} aria-label="SIAC eligibility">
        <GlassCard className="v2-reskin">
          <RiskEligibilityPanel
            account={account}
            trades={[]}
            daily={daily}
            maxDd={maxDd}
            onChanged={onChanged}
            header={(
              <div className="ov-siac__head">
                <SiacLogo size={40} />
                <div>
                  <h2 className="v2-card__title">SIAC eligibility</h2>
                  <p className="v2-dim">Auto-checked from this account&apos;s journal history. Capital protection first.</p>
                </div>
              </div>
            )}
          />
        </GlassCard>
      </section>
    );
  }

  return (
    <section ref={sectionRef} className="ov-row ov-row--even" aria-label="Accounts and SIAC">
      <div className="v2-reskin">
        <PortfolioBreakdown />
      </div>
      <div className="v2-reskin">
        <SiacSummaryCard accounts={accounts} onSelectAccount={onSelectAccount} onChanged={onChanged} />
      </div>
    </section>
  );
}
