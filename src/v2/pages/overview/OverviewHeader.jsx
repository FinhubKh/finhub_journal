import { platformShort } from '../../../lib/accounts';
import AccountSwitcher from '../../shared/AccountSwitcher';
import RiskPill from '../../shared/RiskPill';
import SyncButton from '../../shared/SyncButton';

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
      <div className="ov-head__actions" role="toolbar" aria-label="Overview actions">
        <div className="ov-head__acct">
          <AccountSwitcher variant="toolbar" />
        </div>
        {isAccountView ? <RiskPill onClick={onOpenSiac} /> : null}
        <SyncButton variant="toolbar" />
      </div>
    </header>
  );
}
