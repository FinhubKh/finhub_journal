import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LuArrowRight, LuDownload, LuLogOut } from 'react-icons/lu';
import { useAuth } from '../../../context/AuthContext';
import { useAppPath } from '../../../context/BasePathContext';
import { useTheme } from '../../../context/ThemeContext';
import { useProfileSettings } from '../../../hooks/useProfileSettings';
import { V2_DASHBOARD } from '../../shell/nav';
import { useV2Prefs } from '../../V2Prefs';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import Field from '../../ui/Field';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';
import Seg from '../../ui/Seg';
import Switch from '../../ui/Switch';
import './settings.css';

const THEMES = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export default function SettingsPage() {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { solid, setSolid } = useV2Prefs();
  const [notice, setNotice] = useState(null);
  const profile = useProfileSettings({ onNotice: setNotice });
  const solidLabelId = useId();
  const solidHintId = useId();

  async function handleSignOut() {
    await signOut();
    navigate(appPath('/'));
  }

  return (
    <>
      <header className="st-head">
        <h2 className="st-head__title">Settings</h2>
        <p className="st-head__sub">Profile, appearance and data export.</p>
      </header>

      <div className="st-stack">
        <GlassCard className="st-card" title="Profile">
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title">Signed in as</p>
              <p className="st-row__sub">{profile.email}</p>
            </div>
            <Button variant="danger" onClick={handleSignOut}>
              <LuLogOut aria-hidden="true" />
              Sign out
            </Button>
          </div>
          <form
            className="st-row"
            onSubmit={(e) => {
              e.preventDefault();
              profile.saveName();
            }}
          >
            <div className="st-name">
              <Field label="Display name">
                <Input
                  value={profile.name}
                  onChange={(e) => profile.setName(e.target.value)}
                  placeholder="e.g. FinhubKH_Trader1"
                  maxLength={60}
                />
              </Field>
              <Button variant="primary" type="submit" disabled={profile.savingName || !profile.name.trim()}>
                {profile.savingName ? 'Saving…' : 'Save'}
              </Button>
            </div>
            <p className="st-msg" role="status" data-tone={profile.nameMsg?.type === 'error' ? 'bad' : 'good'}>
              {profile.nameMsg?.text || ''}
            </p>
          </form>
        </GlassCard>

        <GlassCard className="st-card" title="Appearance">
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title">Theme</p>
              <p className="st-row__sub">Shared with the classic design.</p>
            </div>
            <Seg label="Theme" options={THEMES} value={theme} onChange={setTheme} />
          </div>
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title" id={solidLabelId}>Solid panels</p>
              <p className="st-row__sub" id={solidHintId}>
                Turns off the frosted-glass blur. Easier to read, and lighter on older devices.
              </p>
            </div>
            <Switch checked={solid} onChange={setSolid} labelledBy={solidLabelId} describedBy={solidHintId} />
          </div>
        </GlassCard>

        <GlassCard className="st-card" title="Data">
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title">Export trades</p>
              <p className="st-row__sub">Download all your trades as CSV.</p>
            </div>
            <Button disabled={profile.exporting} onClick={profile.exportTrades}>
              <LuDownload aria-hidden="true" />
              {profile.exporting ? 'Exporting…' : 'Export CSV'}
            </Button>
          </div>
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title">Trading accounts</p>
              <p className="st-row__sub">Accounts, investor-password sync and SIAC eligibility.</p>
            </div>
            <Link className="v2-btn v2-btn--ghost" to={`${V2_DASHBOARD}/accounts`}>
              Manage accounts
              <LuArrowRight aria-hidden="true" />
            </Link>
          </div>
        </GlassCard>
      </div>

      <ConfirmModal
        open={Boolean(notice)}
        title={notice?.title}
        message={notice?.message}
        confirmLabel="OK"
        onClose={() => setNotice(null)}
      />
    </>
  );
}
