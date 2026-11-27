import { LuCheck, LuChevronDown } from 'react-icons/lu';
import { useAccountSwitcher } from '../../hooks/useAccountSwitcher';
import { PORTFOLIO_OPTION } from '../../lib/accountSwitcher';
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu';
import './controls.css';

function Option({ selected, title, subtitle, onSelect }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={selected} className="v2-menu__item hc-opt" onClick={onSelect}>
      <span className="hc-opt__text">
        <span className="hc-opt__title">{title}</span>
        {subtitle ? <span className="hc-opt__sub">{subtitle}</span> : null}
      </span>
      {selected ? <LuCheck className="hc-opt__check" aria-hidden="true" /> : null}
    </button>
  );
}

/**
 * Portfolio / account view switcher. variant 'sidebar' shows "name · type"; 'toolbar' (page
 * headers) shows "View  name". Fills its container's width.
 */
export default function AccountSwitcher({ variant = 'toolbar' }) {
  const sw = useAccountSwitcher();
  const sidebar = variant === 'sidebar';

  const trigger = (
    <span className="hc-acct">
      <span className="hc-acct__text">
        {sidebar ? null : <span className="hc-acct__eyebrow">View</span>}
        <span className="hc-acct__title">{sw.title}</span>
        {sidebar && sw.subtitle ? <span className="hc-acct__sub"> · {sw.subtitle}</span> : null}
      </span>
      <LuChevronDown className="hc-acct__chev" aria-hidden="true" />
    </span>
  );

  return (
    <Menu label={`Account view: ${sw.title}`} trigger={trigger} align="start" className="hc-switch">
      <Option
        selected={sw.isPortfolio}
        title={PORTFOLIO_OPTION.title}
        subtitle={PORTFOLIO_OPTION.subtitle}
        onSelect={sw.pickPortfolio}
      />
      {sw.tradingAccounts.length > 0 ? (
        <>
          <MenuSeparator />
          <div role="group" aria-label="Accounts" className="hc-group">
            <div className="hc-group__label" aria-hidden="true">Accounts</div>
            {sw.tradingAccounts.map((a) => (
              <Option key={a.id} selected={sw.isSelected(a.id)} title={a.name} onSelect={() => sw.pickAccount(a.id)} />
            ))}
          </div>
        </>
      ) : null}
      <MenuSeparator />
      <MenuItem onClick={sw.manageAccounts}>Manage accounts</MenuItem>
    </Menu>
  );
}
