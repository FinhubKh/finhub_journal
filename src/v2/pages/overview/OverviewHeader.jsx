import { platformShort } from '../../../lib/accounts';
import { overviewDenominationLabel } from '../../../lib/overviewHealth';
import BrokerLogo from '../../shared/BrokerLogo';
import { brokerListLabel } from './overviewBrokers';

export default function OverviewHeader({ isAccountView, activeAccount, denomination, brokers = [], tabs = null, edgeLine = null }) {
  const subtitle = isAccountView
    ? [brokers[0]?.name, platformShort(activeAccount.platform)].filter(Boolean).join(' · ') || 'Single account'
    : 'Combined performance across all accounts';
  const logo = isAccountView ? brokers[0] : null;

  return (
    <header className="ov-head">
      <div className="ov-head__lead">
        <div className="ov-head__main">
          <div className="ov-head__title">
            {logo?.logo ? <BrokerLogo key={logo.logo} broker={logo.name} server={logo.server} size={36} className="ov-head__logo" /> : null}
            <h2 className="ov-head__name">{isAccountView ? activeAccount.name : 'Portfolio'}</h2>
          </div>
          <p className="ov-head__sub">
            <span>
              {subtitle}
              {denomination ? ` · ${overviewDenominationLabel(denomination)}` : ''}
            </span>
          </p>
          {!isAccountView && brokers.length > 0 ? (
            <p className="ov-head__brokers" title={brokers.map((b) => b.name).join(', ')}>
              {brokers.slice(0, 3).some((b) => b.logo) ? (
                <span className="ov-head__logos">
                  {brokers.slice(0, 3).filter((b) => b.logo).map((b) => (
                    <BrokerLogo key={b.name} broker={b.name} server={b.server} size={20} className="ov-head__mini" />
                  ))}
                </span>
              ) : null}
              <span>{brokerListLabel(brokers)}</span>
            </p>
          ) : null}
          {edgeLine ? <p className="ov-head__edge">{edgeLine}</p> : null}
        </div>
      </div>
      {tabs ? <div className="ov-head__tabs">{tabs}</div> : null}
    </header>
  );
}
