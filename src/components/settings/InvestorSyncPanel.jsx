// src/components/settings/InvestorSyncPanel.jsx
import { useInvestorConnect } from '../../hooks/useInvestorConnect';
import SyncLoadingModal from '../common/SyncLoadingModal';
import PasswordInput from '../common/PasswordInput';
import BrokerServerFields from './BrokerServerFields';
import CustomDropdown from '../common/CustomDropdown';
import { PLATFORMS, platformLabel, normalizePlatform } from '../../lib/accounts';
import { INVESTOR_COPY, connectIntro, investorStatusView, verifyingNote } from '../../lib/investorConnect';
import {
  btnDanger, btnGhost, btnOutline, btnPrimary, btnSm, input, label, msgError, sectionLabel, select,
} from '../../lib/ui';

const formSelectBtn = `${select} inline-flex items-center justify-between gap-2 text-left font-normal`;

function StatusBadge({ ok, okLabel, idleLabel }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
        ok
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
          : 'bg-zinc-50 text-zinc-500 ring-1 ring-inset ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:ring-zinc-700'
      }`}
    >
      {ok ? okLabel : idleLabel}
    </span>
  );
}

export default function InvestorSyncPanel({ account, status, onChanged, compact = false }) {
  const c = useInvestorConnect({ account, status, onChanged });
  const { form, setField, busy, msg, editingExisting } = c;
  const plat = platformLabel(form.platform);
  const view = investorStatusView(status);

  return (
    <div className={`${compact ? 'bg-transparent px-4 py-4 md:px-5' : 'border-t border-zinc-100 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-900 md:px-5'}`}>
      <SyncLoadingModal
        open={c.syncModalOpen}
        accountName={account?.name}
        stage={c.syncStage}
        platform={account?.platform || form.platform}
        kind={c.progressKind}
        onBackground={c.syncInBackground}
      />
      {!compact ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className={sectionLabel}>Investor password sync</p>
          <StatusBadge
            ok={Boolean(status)}
            okLabel="Connected"
            idleLabel="Not connected"
          />
        </div>
      ) : null}

      {c.formOpen ? (
        <form className="mt-1 space-y-3" onSubmit={c.save}>
          {editingExisting ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {INVESTOR_COPY.updateIntro}
            </p>
          ) : null}
          <div>
            <label className={label}>Platform</label>
            <CustomDropdown
              className="w-full"
              menuClassName="w-full"
              buttonClassName={formSelectBtn}
              value={normalizePlatform(form.platform)}
              onChange={(v) => setField('platform', v)}
              options={PLATFORMS}
              disabled={busy}
            />
            <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              Choose MetaTrader 4 or 5 to match the account you are connecting.
            </p>
          </div>
          <BrokerServerFields
            platform={form.platform}
            brokerId={form.brokerId}
            serverChoice={form.serverChoice}
            customServer={form.customServer}
            disabled={busy}
            onChange={c.applyBrokerFields}
          />
          <div>
            <label className={label}>{plat} login</label>
            <input
              name="login"
              className={input}
              placeholder={`${plat} login number`}
              value={form.login}
              onChange={(e) => setField('login', e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy}
              required
            />
          </div>
          <div>
            <label className={label}>{editingExisting ? 'New investor password' : 'Investor password'}</label>
            <PasswordInput
              name="investorPassword"
              placeholder={editingExisting ? INVESTOR_COPY.updatePasswordPlaceholder : 'Investor (read-only) password'}
              value={form.investorPassword}
              onChange={(e) => setField('investorPassword', e.target.value)}
              autoComplete="new-password"
              autoFocus={editingExisting}
              disabled={busy}
            />
          </div>
          {busy ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400" role="status">
              {verifyingNote(form.platform)}
            </p>
          ) : null}
          {msg && <p className={msgError} role="alert">{msg}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button className={btnPrimary} type="submit" disabled={busy}>
              {busy ? 'Verifying...' : editingExisting ? 'Save & verify' : 'Connect'}
            </button>
            <button className={btnGhost} type="button" onClick={busy ? c.cancelVerify : c.closeForm}>Cancel</button>
          </div>
        </form>
      ) : status ? (
        <>
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {view.serverLine}
          </p>
          <p
            className={`mt-2 text-xs font-medium ${view.synced ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-400'}`}
            title={view.syncedTitle}
          >
            {view.syncedText}
          </p>
          {view.error?.kind === 'retry' ? (
            <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400" title={view.error.title}>
              {view.error.text}
            </p>
          ) : view.error ? (
            <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{view.error.text}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className={btnSm} type="button" disabled={busy} onClick={() => void c.syncNow()}>
              Sync now
            </button>
            <button className={btnOutline} type="button" disabled={busy} onClick={() => c.openForm(status)}>
              {INVESTOR_COPY.updateCta}
            </button>
            <button
              className={btnDanger}
              type="button"
              disabled={busy}
              onClick={() => void c.disconnect()}
            >
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {connectIntro(account?.platform)}
          </p>
          <button className={`${btnOutline} mt-3`} type="button" onClick={() => c.openForm(null)}>
            Connect via investor password
          </button>
        </>
      )}
    </div>
  );
}
