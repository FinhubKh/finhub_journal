import RiskStatusPill from '../../../components/common/RiskStatusPill';
import SyncNowButton from '../../../components/common/SyncNowButton';
import AccountViewDropdown from '../../../components/layout/AccountViewDropdown';
import { platformShort } from '../../../lib/accounts';

export default function OverviewHeader({ isAccountView, activeAccount, denomination, onOpenSiac }) {
  const subtitle = isAccountView
    ? [activeAccount.broker, platformShort(activeAccount.platform)].filter(Boolean).join(' · ') || 'Single account'
    : 'Combined performance across all accounts';

  return (
    <header className="ov-head">
      <div className="ov-head__main">
        <div className="ov-head__title">
          <h2 className="ov-head__name">{isAccountView ? activeAccount.name : 'Portfolio'}</h2>
          {denomination ? (
            <span className="ov-chip" title={isAccountView ? 'Account currency' : 'Portfolio totals are shown in USD'}>
              {denomination}
            </span>
          ) : null}
        </div>
        <p className="ov-head__sub">{subtitle}</p>
      </div>
      {/* Classic controls, re-skinned until their native versions ship. */}
      <div className="ov-head__actions v2-reskin" role="toolbar" aria-label="Overview actions">
        <div className="ov-head__acct">
          <AccountViewDropdown variant="toolbar" />
        </div>
        {isAccountView ? <RiskStatusPill variant="toolbar" onClick={onOpenSiac} /> : null}
        <SyncNowButton variant="toolbar" />
      </div>
    </header>
  );
}
