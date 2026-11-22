import { useMemo } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import SiacLogo from '../../../components/common/SiacLogo';
import PortfolioBreakdown from '../../../components/dashboard/PortfolioBreakdown';
import SiacSummaryCard from '../../../components/dashboard/SiacSummaryCard';
import RiskEligibilityPanel from '../../../components/settings/RiskEligibilityPanel';
import GlassCard from '../../ui/GlassCard';

/**
 * True when classic PortfolioBreakdown would render a card. It returns null unless MORE THAN ONE
 * journal row both matches a trading account and has trades (trade_count > 0), so its wrapper
 * would otherwise leave an empty half-column. Keep this row filter in step with
 * src/components/dashboard/PortfolioBreakdown.jsx.
 */
function usePortfolioBreakdownVisible() {
  const { journalAccounts, tradingAccounts } = useAppData();
  return useMemo(() => {
    const byId = Object.fromEntries(tradingAccounts.map((a) => [a.id, a]));
    const rows = (journalAccounts || []).filter((row) => (
      byId[row.account_id] && (Number(row.trade_count) || 0) > 0
    ));
    return rows.length > 1;
  }, [journalAccounts, tradingAccounts]);
}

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
  const showBreakdown = usePortfolioBreakdownVisible();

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

  const siac = (
    <div className="v2-reskin">
      <SiacSummaryCard accounts={accounts} onSelectAccount={onSelectAccount} onChanged={onChanged} />
    </div>
  );

  // Without the breakdown the SIAC card takes the full width instead of leaving a blank column.
  if (!showBreakdown) {
    return (
      <section ref={sectionRef} aria-label="Accounts and SIAC">
        {siac}
      </section>
    );
  }

  return (
    <section ref={sectionRef} className="ov-row ov-row--even" aria-label="Accounts and SIAC">
      <div className="v2-reskin">
        <PortfolioBreakdown />
      </div>
      {siac}
    </section>
  );
}
