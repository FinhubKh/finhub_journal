import { NavLink } from 'react-router-dom';
import {
  LuChartPie,
  LuShield,
  LuSlidersHorizontal,
  LuUsers,
  LuUsersRound,
  LuWallet,
} from 'react-icons/lu';
import { BrandLogo } from '../../../components/BrandLogo';
import { useAuth } from '../../../context/AuthContext';
import { adminSectionGroups, visibleAdminSections } from '../../../lib/adminView';
import AccountMenu from '../../shell/AccountMenu';
import { V2_ADMIN, v2AdminPath } from '../../shell/nav';
import useMediaQuery from '../../shell/useMediaQuery';
import ThemeToggle from '../../ui/ThemeToggle';
import './admin.css';

const ICONS = {
  overview: LuChartPie,
  users: LuUsers,
  teams: LuUsersRound,
  accounts: LuWallet,
  limits: LuSlidersHorizontal,
  siac: LuShield,
};

function SectionLink({ item, count, className }) {
  const Icon = ICONS[item.id];
  return (
    <NavLink
      to={v2AdminPath(item.id)}
      end
      className={({ isActive }) => `${className}${isActive ? ' is-active' : ''}`}
    >
      <Icon aria-hidden="true" />
      <span className="adm-nav__label">{item.label}</span>
      {count != null ? <span className="adm-nav__count num">{count}</span> : null}
    </NavLink>
  );
}

function AdminSidebar({ counts, name, email }) {
  return (
    <aside className="v2-side v2-glass" aria-label="Sidebar">
      <div className="v2-side__brand">
        <BrandLogo size="md" to={V2_ADMIN} tagline="Admin" />
      </div>
      <nav className="v2-side__nav adm-nav" aria-label="Admin sections">
        {adminSectionGroups().map(([group, items]) => (
          <div key={group} className="adm-nav__group">
            <p className="adm-nav__heading">{group}</p>
            {items.map((item) => (
              <SectionLink key={item.id} item={item} count={counts[item.id]} className="v2-navlink adm-navlink" />
            ))}
          </div>
        ))}
      </nav>
      <div className="v2-side__foot">
        <div className="v2-user">
          <div className="v2-user__name">{name || 'Admin'}</div>
          <div className="v2-user__mail">{email}</div>
        </div>
      </div>
    </aside>
  );
}

function AdminTabs({ counts }) {
  return (
    <nav className="adm-tabs v2-glass" aria-label="Admin sections">
      {visibleAdminSections().map((item) => (
        <SectionLink key={item.id} item={item} count={counts[item.id]} className="adm-tab" />
      ))}
    </nav>
  );
}

/**
 * Frame of the v2 admin console. Admins never see the dashboard shell (its journal nav, account
 * switcher and Add trade have no meaning for them), so this is its own: the dashboard's glass
 * sidebar and topbar layout with the admin sections, and a scrolling section strip under 1024px.
 */
export default function AdminShell({ counts, title, subtitle, actions, children }) {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { user } = useAuth();
  const name = user?.user_metadata?.display_name || '';
  const email = user?.email || '';

  return (
    <div className="v2-app adm-app" data-nav={isDesktop ? 'side' : 'top'}>
      {isDesktop ? <AdminSidebar counts={counts} name={name} email={email} /> : null}
      <div className="v2-main">
        <header className="v2-top adm-top">
          <div className="adm-top__text">
            <h1 className="v2-top__title">{title}</h1>
            {subtitle ? <p className="adm-top__sub">{subtitle}</p> : null}
          </div>
          {actions}
          <ThemeToggle />
          <AccountMenu name={name} email={email} admin />
        </header>
        {!isDesktop ? <AdminTabs counts={counts} /> : null}
        <main className="v2-content">{children}</main>
      </div>
    </div>
  );
}
