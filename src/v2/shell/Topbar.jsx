import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LuLogOut, LuMoon, LuPlus, LuSettings, LuSun } from 'react-icons/lu';
import { getUserDisplayName, getUserEmail } from '../../api/auth';
import ManualTradeModal from '../../components/modals/ManualTradeModal';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { V2_BASE } from '../../lib/basePath';
import { userInitials } from '../lib/userInitials';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu';
import { V2_DASHBOARD, navItemForPath } from './nav';

export default function Topbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [addOpen, setAddOpen] = useState(false);

  const title = navItemForPath(pathname)?.label ?? 'Dashboard';
  const name = getUserDisplayName();
  const email = getUserEmail();

  async function handleSignOut() {
    await signOut();
    navigate(V2_BASE);
  }

  return (
    <>
      <header className="v2-top v2-glass">
        <h1 className="v2-top__title">{title}</h1>
        <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
          {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
        </IconButton>
        <Button variant="primary" onClick={() => setAddOpen(true)}>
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
          <MenuItem danger icon={<LuLogOut aria-hidden="true" />} onClick={handleSignOut}>
            Sign out
          </MenuItem>
        </Menu>
      </header>
      {/* Outside the header: .v2-glass uses backdrop-filter, which would trap this fixed modal. */}
      <ManualTradeModal isOpen={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
