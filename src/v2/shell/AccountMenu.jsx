import { useNavigate } from 'react-router-dom';
import { LuLogOut, LuSettings } from 'react-icons/lu';
import { useAuth } from '../../context/AuthContext';
import { V2_BASE } from '../../lib/basePath';
import { userInitials } from '../lib/userInitials';
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu';
import { V2_DASHBOARD } from './nav';

export default function AccountMenu({ name, email, admin = false }) {
  const navigate = useNavigate();
  const { signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    navigate(V2_BASE);
  }

  return (
    <Menu label="Account menu" trigger={<span className="v2-avatar">{userInitials(name || email)}</span>}>
      <div className="v2-menu__head">
        <div className="v2-user__name">{name || (admin ? 'Admin' : 'Trader')}</div>
        <div className="v2-user__mail">{email}</div>
      </div>
      <MenuSeparator />
      {!admin ? (
        <MenuItem icon={<LuSettings aria-hidden="true" />} onClick={() => navigate(`${V2_DASHBOARD}/settings`)}>
          Settings
        </MenuItem>
      ) : null}
      <MenuItem danger icon={<LuLogOut aria-hidden="true" />} onClick={handleSignOut}>
        Sign out
      </MenuItem>
    </Menu>
  );
}
