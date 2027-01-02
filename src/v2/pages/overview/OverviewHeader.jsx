import { platformShort } from '../../../lib/accounts';
import { overviewDenominationLabel } from '../../../lib/overviewHealth';

export default function OverviewHeader({ isAccountView, activeAccount, denomination, tabs = null, edgeLine = null }) {
  const subtitle = isAccountView
    ? [activeAccount.broker, platformShort(activeAccount.platform)].filter(Boolean).join(' · ') || 'Single account'
    : 'Combined performance across all accounts';

  return (
    <header className="ov-head">
      <div className="ov-head__main">
        <h2 className="ov-head__name">{isAccountView ? activeAccount.name : 'Portfolio'}</h2>
        <p className="ov-head__sub">
          <span>
            {subtitle}
            {denomination ? ` · ${overviewDenominationLabel(denomination)}` : ''}
          </span>
        </p>
        {edgeLine ? <p className="ov-head__edge">{edgeLine}</p> : null}
      </div>
      {tabs ? <div className="ov-head__tabs">{tabs}</div> : null}
    </header>
  );
}
