import { useMemo } from 'react';
import SiacLogo from '../../../components/common/SiacLogo';
import { useAppData } from '../../../context/AppDataContext';
import { portfolioBreakdownRows } from '../../../lib/portfolioBreakdown';
import SiacEligibility from '../../shared/SiacEligibility';
import GlassCard from '../../ui/GlassCard';
import PortfolioCard from './PortfolioCard';
import SiacAccountsCard from './SiacAccountsCard';

/**
 * Single account: full SIAC eligibility with the track picker.
 * Portfolio: per-account SIAC status, next to "By account" when more than one account has trades.
 */
export default function SiacSection({
  isAccountView,
  account,
  accounts,
  daily,
  maxDd,
  onSelectAccount,
  onChanged,
}) {
  const { journalAccounts, tradingAccounts } = useAppData();
  const breakdown = useMemo(
    () => portfolioBreakdownRows(journalAccounts, tradingAccounts),
    [journalAccounts, tradingAccounts],
  );

  if (isAccountView) {
    return (
      <section id="v2-overview-siac" tabIndex={-1} aria-label="SIAC eligibility">
        <GlassCard>
          <SiacEligibility
            account={account}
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

  const siac = <SiacAccountsCard accounts={accounts} onSelectAccount={onSelectAccount} onChanged={onChanged} />;

  // Without the breakdown the SIAC card takes the full width instead of leaving a blank column.
  if (breakdown.length <= 1) {
    return (
      <section id="v2-overview-siac" tabIndex={-1} aria-label="Accounts and SIAC">
        {siac}
      </section>
    );
  }

  return (
    <section id="v2-overview-siac" tabIndex={-1} className="ov-row ov-row--even" aria-label="Accounts and SIAC">
      <PortfolioCard rows={breakdown} onSelectAccount={onSelectAccount} />
      {siac}
    </section>
  );
}
