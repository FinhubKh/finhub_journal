import { NavLink, useNavigate } from 'react-router-dom';
import {
  LuChartPie,
  LuLogOut,
  LuMoon,
  LuShield,
  LuSlidersHorizontal,
  LuSun,
  LuUndo2,
  LuUsers,
  LuUsersRound,
  LuWallet,
} from 'react-icons/lu';
import { BrandLogo } from '../../../components/BrandLogo';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { V2_BASE } from '../../../lib/basePath';
import { ADMIN_SECTIONS, adminSectionGroups } from '../../../lib/adminView';
import { userInitials } from '../../lib/userInitials';
import { V2_ADMIN, v2AdminPath } from '../../shell/nav';
import useBackToClassic from '../../shell/useBackToClassic';
import useMediaQuery from '../../shell/useMediaQuery';
import { IconButton } from '../../ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '../../ui/Menu';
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
      <span className="ad-nav__label">{item.label}</span>
      {count != null ? <span className="ad-nav__count num">{count}</span> : null}
    </NavLink>
  );
}

function AdminSidebar({ counts, name, email }) {
  return (
    <aside className="v2-side v2-glass" aria-label="Sidebar">
      <div className="v2-side__brand">
        <BrandLogo size="md" to={V2_ADMIN} tagline="Admin" />
      </div>
      <nav className="v2-side__nav ad-nav" aria-label="Admin sections">
        {adminSectionGroups().map(([group, items]) => (
          <div key={group} className="ad-nav__group">
            <p className="ad-nav__heading">{group}</p>
            {items.map((item) => (
              <SectionLink key={item.id} item={item} count={counts[item.id]} className="v2-navlink ad-navlink" />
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
    <nav className="ad-tabs v2-glass" aria-label="Admin sections">
      {ADMIN_SECTIONS.map((item) => (
        <SectionLink key={item.id} item={item} count={counts[item.id]} className="ad-tab" />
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
  const navigate = useNavigate();
  const backToClassic = useBackToClassic();
  const { user, signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const name = user?.user_metadata?.display_name || '';
  const email = user?.email || '';

  async function handleSignOut() {
    await signOut();
    navigate(V2_BASE);
  }

  return (
    <div className="v2-app ad-app" data-nav={isDesktop ? 'side' : 'top'}>
      {isDesktop ? <AdminSidebar counts={counts} name={name} email={email} /> : null}
      <div className="v2-main">
        <header className="v2-top v2-glass ad-top">
          <div className="ad-top__text">
            <h1 className="v2-top__title">{title}</h1>
            {subtitle ? <p className="ad-top__sub">{subtitle}</p> : null}
          </div>
          {actions}
          <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
            {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          </IconButton>
          <Menu label="Account menu" trigger={<span className="v2-avatar">{userInitials(name || email)}</span>}>
            <div className="v2-menu__head">
              <div className="v2-user__name">{name || 'Admin'}</div>
              <div className="v2-user__mail">{email}</div>
            </div>
            <MenuSeparator />
            <MenuItem icon={<LuUndo2 aria-hidden="true" />} onClick={backToClassic}>
              Back to classic
            </MenuItem>
            <MenuItem danger icon={<LuLogOut aria-hidden="true" />} onClick={handleSignOut}>
              Sign out
            </MenuItem>
          </Menu>
        </header>
        {!isDesktop ? <AdminTabs counts={counts} /> : null}
        <main className="v2-content">{children}</main>
      </div>
    </div>
  );
}
