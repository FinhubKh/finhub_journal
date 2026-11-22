import { NavLink } from 'react-router-dom';
import { LuPanelLeftClose } from 'react-icons/lu';
import { BrandLogo } from '../../components/BrandLogo';
import AccountViewDropdown from '../../components/layout/AccountViewDropdown';
import { useAuth } from '../../context/AuthContext';
import { IconButton } from '../ui/IconButton';
import { PRIMARY_NAV, TRAILING_NAV, V2_DASHBOARD } from './nav';
import { NavIcon } from './navIcons';

function SideLink({ item }) {
  return (
    <NavLink to={item.path} className={({ isActive }) => `v2-navlink${isActive ? ' is-active' : ''}`}>
      <NavIcon id={item.id} />
      <span>{item.label}</span>
    </NavLink>
  );
}

export default function Sidebar({ onFold }) {
  const { user } = useAuth();
  const name = user?.user_metadata?.display_name || '';
  const email = user?.email || '';

  return (
    <aside className="v2-side v2-glass" aria-label="Sidebar">
      <div className="v2-side__brand">
        <BrandLogo size="md" to={`${V2_DASHBOARD}/overview`} />
      </div>
      {/* Classic component, re-skinned until the native switcher ships. */}
      <div className="v2-reskin">
        <AccountViewDropdown variant="sidebar" />
      </div>
      <nav className="v2-side__nav" aria-label="Main navigation">
        {PRIMARY_NAV.map((item) => <SideLink key={item.id} item={item} />)}
        <div className="v2-side__sep" role="separator" />
        {TRAILING_NAV.map((item) => <SideLink key={item.id} item={item} />)}
      </nav>
      <div className="v2-side__foot">
        <div className="v2-user">
          <div className="v2-user__name">{name || 'Trader'}</div>
          <div className="v2-user__mail">{email}</div>
        </div>
        <IconButton label="Fold sidebar into dock" onClick={onFold}>
          <LuPanelLeftClose aria-hidden="true" />
        </IconButton>
      </div>
    </aside>
  );
}
