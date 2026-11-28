import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { useProfileSettings } from '../hooks/useProfileSettings';
import {
  btnDanger, btnGhost, btnPrimary, btnSecondary, card, cardBody,
  input, label, msgError, msgSuccess, sectionLabel,
} from '../lib/ui';
import { useAppPath } from '../context/BasePathContext';
import { V2_HOME } from '../lib/basePath';

function SettingsSection({ title, children, id }) {
  return (
    <section className="space-y-2" id={id}>
      {title && <h2 className={sectionLabel}>{title}</h2>}
      <div className={card}>{children}</div>
    </section>
  );
}

function SettingsRow({ title, sub, children }) {
  return (
    <div className={`${cardBody} flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800`}>
      <div>
        <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</div>
        {sub && <div className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { alert } = useDialog();
  const { signOut } = useAuth();
  const profile = useProfileSettings({ onNotice: (notice) => alert(notice) });
  const {
    email,
    name: dnInput,
    setName: setDnInput,
    nameMsg: dnMsg,
    savingName: dnSaving,
    saveName: saveDisplayName,
    exporting,
    exportTrades: exportCSV,
  } = profile;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col px-4 pb-6 pt-4 md:px-6 md:pt-6">
      <div className="mb-5 shrink-0">
        <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Settings</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Profile and data export.</p>
      </div>

      <div className="flex flex-1 flex-col space-y-5">
        <SettingsSection title="Profile">
          <SettingsRow title="Signed in as" sub={email}>
            <button className={btnDanger} type="button" onClick={async () => { await signOut(); navigate(appPath('/')); }}>Sign Out</button>
          </SettingsRow>
          <div className={`${cardBody} space-y-3`}>
            <label className={label}>Display name</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${input} min-w-[200px] flex-1`}
                type="text"
                placeholder="e.g. FinhubKH_Trader1"
                value={dnInput}
                onChange={(e) => setDnInput(e.target.value)}
              />
              <button className={btnPrimary} type="button" disabled={dnSaving} onClick={saveDisplayName}>
                {dnSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
            {dnMsg && <p className={dnMsg.type === 'error' ? msgError : msgSuccess}>{dnMsg.text}</p>}
          </div>
        </SettingsSection>

        <SettingsSection title="Design">
          <SettingsRow
            title="New design"
            sub="A glass redesign of the whole journal, on the same data. Back to classic is in its avatar menu."
          >
            <Link className={btnSecondary} to={V2_HOME}>Try the new design</Link>
          </SettingsRow>
        </SettingsSection>

        <SettingsSection title="Export">
          <SettingsRow title="Export trades" sub="Download all your trades as CSV">
            <button className={btnGhost} type="button" disabled={exporting} onClick={exportCSV}>
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </SettingsRow>
        </SettingsSection>
      </div>
    </div>
  );
}
