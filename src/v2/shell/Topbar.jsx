import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LuLogOut, LuMoon, LuPlus, LuSettings, LuSun, LuUndo2 } from 'react-icons/lu';
import { useAppData } from '../../context/AppDataContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { V2_BASE } from '../../lib/basePath';
import { useRovingToolbar } from '../lib/useRovingToolbar';
import { userInitials } from '../lib/userInitials';
import AccountSwitcher from '../shared/AccountSwitcher';
import ManualTradeModal from '../shared/ManualTradeModal';
import RiskPill from '../shared/RiskPill';
import SyncButton from '../shared/SyncButton';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu';
import { V2_DASHBOARD, navItemForPath } from './nav';
import useBackToClassic from './useBackToClassic';

const CONTROL_ITEMS = ':scope > .v2-top__acct .v2-menu__trigger, :scope > .hc-pill, :scope > .hc-sync .v2-btn';

export default function Topbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { activeAccount } = useAppData();
  const { isDark, toggleTheme } = useTheme();
  const [addOpen, setAddOpen] = useState(false);
  const backToClassic = useBackToClassic();
  const controlsRef = useRef(null);

  useRovingToolbar(controlsRef, CONTROL_ITEMS);

  const title = navItemForPath(pathname)?.label ?? 'Dashboard';
  const name = user?.user_metadata?.display_name || '';
  const email = user?.email || '';

  async function handleSignOut() {
    await signOut();
    navigate(V2_BASE);
  }

  function handleOpenSiac() {
    const overviewSiac = document.getElementById('v2-overview-siac');
    if (overviewSiac) {
      // The section has tabIndex -1: focus follows the jump for keyboard and screen-reader users.
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      overviewSiac.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      overviewSiac.focus({ preventScroll: true });
      return;
    }
    if (activeAccount?.id) navigate(`${V2_DASHBOARD}/accounts/${activeAccount.id}`);
  }

  return (
    <>
      <header className="v2-top">
        <h1 className="v2-top__title">{title}</h1>

        <div
          ref={controlsRef}
          className="v2-top__controls"
          role="toolbar"
          focusgroup="toolbar wrap"
          aria-label="Account controls"
        >
          <div className="v2-top__acct">
            <AccountSwitcher variant="toolbar" />
          </div>
          <RiskPill onClick={handleOpenSiac} />
          <SyncButton variant="toolbar" />
        </div>

        <div className="v2-top__util">
          <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
            {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          </IconButton>
          {/* Icon-only on phones (the label is hidden by CSS), so the name comes from aria-label. */}
          <Button variant="primary" className="v2-top__add" aria-label="Add trade" onClick={() => setAddOpen(true)}>
            <LuPlus aria-hidden="true" />
            <span className="v2-top__add-label">Add trade</span>
          </Button>
          <Menu label="Account menu" trigger={<span className="v2-avatar">{userInitials(name || email)}</span>}>
            <div className="v2-menu__head">
              <div className="v2-user__name">{name || 'Trader'}</div>
              <div className="v2-user__mail">{email}</div>
            </div>
            <MenuSeparator />
            <MenuItem icon={<LuSettings aria-hidden="true" />} onClick={() => navigate(`${V2_DASHBOARD}/settings`)}>
              Settings
            </MenuItem>
            <MenuItem icon={<LuUndo2 aria-hidden="true" />} onClick={backToClassic}>
              Back to classic
            </MenuItem>
            <MenuItem danger icon={<LuLogOut aria-hidden="true" />} onClick={handleSignOut}>
              Sign out
            </MenuItem>
          </Menu>
        </div>
      </header>
      <ManualTradeModal open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
