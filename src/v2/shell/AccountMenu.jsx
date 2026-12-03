import { useNavigate } from 'react-router-dom';
import { LuLayoutDashboard, LuLogOut, LuSettings, LuShield } from 'react-icons/lu';
import { useAuth } from '../../context/AuthContext';
import {
  adminAbsoluteUrl,
  isAdminHost,
  journalAbsoluteUrl,
} from '../../lib/adminHost';
import { V2_BASE } from '../../lib/basePath';
import { userInitials } from '../lib/userInitials';
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu';
import LoadDemoItem from './LoadDemoItem';
import { V2_ADMIN, V2_DASHBOARD } from './nav';

function navigateOrAssign(navigate, absoluteUrl, sameOriginPath) {
  if (absoluteUrl.startsWith('http') && typeof window !== 'undefined'
      && !absoluteUrl.startsWith(window.location.origin)) {
    window.location.assign(absoluteUrl);
    return;
  }
  navigate(sameOriginPath);
}

export default function AccountMenu({ name, email, admin = false }) {
  const navigate = useNavigate();
  const { signOut, isAdmin } = useAuth();

  async function handleSignOut() {
    await signOut();
    navigate(V2_BASE);
  }

  function openTraderView() {
    navigateOrAssign(navigate, journalAbsoluteUrl('/v2/dashboard'), V2_DASHBOARD);
  }

  function openAdminConsole() {
    navigateOrAssign(navigate, adminAbsoluteUrl('/v2/admin'), V2_ADMIN);
  }

  return (
    <Menu label="Account menu" trigger={<span className="v2-avatar">{userInitials(name || email)}</span>}>
      <div className="v2-menu__head">
        <div className="v2-user__name">{name || (admin ? 'Admin' : 'Trader')}</div>
        <div className="v2-user__mail">{email}</div>
      </div>
      <MenuSeparator />
      {admin || isAdminHost() ? (
        <MenuItem icon={<LuLayoutDashboard aria-hidden="true" />} onClick={openTraderView}>
          Trader view
        </MenuItem>
      ) : (
        <>
          {isAdmin ? (
            <MenuItem icon={<LuShield aria-hidden="true" />} onClick={openAdminConsole}>
              Admin console
            </MenuItem>
          ) : null}
          <MenuItem icon={<LuSettings aria-hidden="true" />} onClick={() => navigate(`${V2_DASHBOARD}/settings`)}>
            Settings
          </MenuItem>
          {isAdmin ? <LoadDemoItem /> : null}
        </>
      )}
      <MenuItem danger icon={<LuLogOut aria-hidden="true" />} onClick={handleSignOut}>
        Sign out
      </MenuItem>
    </Menu>
  );
}
