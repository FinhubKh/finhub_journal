// src/components/settings/InvestorSyncPanel.jsx
import { useRef, useState } from 'react';
import { connectAndVerifyInvestorCredentials, runInvestorSyncAndWait, removeInvestorCredentials, updateTradingAccount } from '../../api';
import { useDialog } from '../../context/DialogContext';
import { toast } from 'react-toastify';
import SyncLoadingModal from '../common/SyncLoadingModal';
import PasswordInput from '../common/PasswordInput';
import BrokerServerFields from './BrokerServerFields';
import CustomDropdown from '../common/CustomDropdown';
import { PLATFORMS, platformLabel, normalizePlatform } from '../../lib/accounts';
import { AUTO_SYNC_HINT, formatSyncAgo, formatSyncExact, isAutoRetryError } from '../../lib/syncStatus';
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

const EMPTY_CONNECT = {
  platform: 'mt5',
  brokerId: '',
  serverChoice: '',
  customServer: '',
  brokerServer: '',
  brokerName: '',
  login: '',
  investorPassword: '',
};

export default function InvestorSyncPanel({ account, status, onChanged, compact = false }) {
  const { alert, confirm } = useDialog();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(() => ({
    ...EMPTY_CONNECT,
    platform: normalizePlatform(account?.platform),
  }));
  const [busy, setBusy] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncStage, setSyncStage] = useState(null);
  const [msg, setMsg] = useState(null);
  const verifyAbortRef = useRef(null);
  const plat = platformLabel(form.platform);

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function openForm() {
    setForm({
      ...EMPTY_CONNECT,
      platform: normalizePlatform(account?.platform),
    });
    setMsg(null);
    setFormOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.brokerId) {
      setMsg('Choose your broker first.');
      return;
    }
    if (!form.brokerServer.trim() || !form.login.trim() || !form.investorPassword) {
      setMsg(`${plat} server, login, and investor password are all required.`);
      return;
    }
    setBusy(true);
    setMsg(null);
    const abort = new AbortController();
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = abort;
    try {
      const platform = normalizePlatform(form.platform);
      // Persist MT4/MT5 before verify so the bridge routes to the right terminal.
      if (normalizePlatform(account?.platform) !== platform) {
        await updateTradingAccount(account.id, { platform });
      }
      await connectAndVerifyInvestorCredentials({
        tradingAccountId: account.id,
        brokerServer: form.brokerServer.trim(),
        login: form.login.trim(),
        investorPassword: form.investorPassword,
      }, { signal: abort.signal });
      setForm({ ...EMPTY_CONNECT, platform });
      setFormOpen(false);
      await onChanged();
      toast.success('Investor password connected');
    } catch (err) {
      if (abort.signal.aborted || err?.message === 'Verification cancelled.') {
        setMsg(null);
      } else {
        setMsg(err.message || 'Could not verify investor credentials.');
      }
    } finally {
      if (verifyAbortRef.current === abort) verifyAbortRef.current = null;
      setBusy(false);
    }
  }

  function handleCancelVerify() {
    verifyAbortRef.current?.abort();
    verifyAbortRef.current = null;
    setBusy(false);
    setMsg(null);
    setFormOpen(false);
  }

  async function handleSyncNow() {
    setBusy(true);
    setSyncModalOpen(true);
    setSyncStage(null);
    setMsg(null);
    try {
      const result = await runInvestorSyncAndWait(account.id, {
        onStatus: (row) => {
          setSyncStage(row?.sync_stage || null);
          void onChanged();
        },
      });
      await onChanged();
      if (result.ok) {
        toast.success('Trades updated');
      } else {
        // Close the z-300 sync overlay first, or the failure dialog opens underneath it.
        setSyncModalOpen(false);
        await alert({
          title: 'Sync failed',
          message: result.error || 'Sync did not finish.',
        });
      }
    } catch (err) {
      await onChanged();
      setSyncModalOpen(false);
      await alert({
        title: 'Sync failed',
        message: err.message || 'Could not sync.',
      });
    } finally {
      setSyncModalOpen(false);
      setSyncStage(null);
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    const ok = await confirm({
      title: `Disconnect investor password for "${account.name}"?`,
      message: 'You will need to re-enter the investor password to sync via this method again.',
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await removeInvestorCredentials(account.id);
      await onChanged();
    } catch (err) {
      await alert({ title: 'Error', message: err.message || 'Could not disconnect.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${compact ? 'bg-transparent px-4 py-4 md:px-5' : 'border-t border-zinc-100 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-900 md:px-5'}`}>
      <SyncLoadingModal
        open={syncModalOpen}
        accountName={account?.name}
        stage={syncStage}
        platform={account?.platform || form.platform}
        onBackground={() => {
          setSyncModalOpen(false);
          toast.info('Sync continues in the background');
        }}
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

      {status ? (
        <>
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {status.broker_server} · login {status.login}
          </p>
          <p
            className={`mt-2 text-xs font-medium ${status.last_synced_at ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-400'}`}
            title={formatSyncExact(status.last_synced_at)}
          >
            {status.last_synced_at
              ? `Synced ${formatSyncAgo(status.last_synced_at)} · ${AUTO_SYNC_HINT}`
              : 'Not synced yet'}
          </p>
          {status.last_sync_error && isAutoRetryError(status.last_sync_error) ? (
            <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400" title={status.last_sync_error}>
              Sync server hiccup — retrying automatically. Nothing to fix on your side.
            </p>
          ) : status.last_sync_error ? (
            <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">Last sync failed: {status.last_sync_error}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className={btnSm} type="button" disabled={busy} onClick={() => void handleSyncNow()}>
              Sync now
            </button>
            <button
              className={btnDanger}
              type="button"
              disabled={busy}
              onClick={() => void handleDisconnect()}
            >
              Disconnect
            </button>
          </div>
        </>
      ) : formOpen ? (
        <form className="mt-1 space-y-3" onSubmit={handleSave}>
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
            onChange={(next) => {
              setForm((f) => ({
                ...f,
                brokerId: next.brokerId,
                serverChoice: next.serverChoice,
                customServer: next.customServer,
                brokerServer: next.brokerServer,
                brokerName: next.brokerName,
              }));
            }}
          />
          <div>
            <label className={label}>{plat} login</label>
            <input
              className={input}
              placeholder={`${plat} login number`}
              value={form.login}
              onChange={(e) => setField('login', e.target.value)}
              inputMode="numeric"
              autoComplete="off"
            />
          </div>
          <div>
            <label className={label}>Investor password</label>
            <PasswordInput
              placeholder="Investor (read-only) password"
              value={form.investorPassword}
              onChange={(e) => setField('investorPassword', e.target.value)}
              autoComplete="new-password"
            />
          </div>
          {busy ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Checking login with the cloud bridge
              {normalizePlatform(form.platform) === 'mt4' ? ' — MT4 can take up to 2 minutes' : ''}…
            </p>
          ) : null}
          {msg && <p className={msgError}>{msg}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button className={btnPrimary} type="submit" disabled={busy}>{busy ? 'Verifying...' : 'Connect'}</button>
            <button className={btnGhost} type="button" onClick={busy ? handleCancelVerify : () => setFormOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {normalizePlatform(account?.platform) === 'mt4'
              ? 'Choose your broker and MT4 server, then paste a read-only investor password.'
              : 'Pick MT4 or MT5, choose your broker and server, then paste the read-only investor password.'}
          </p>
          <button className={`${btnOutline} mt-3`} type="button" onClick={openForm}>
            Connect via investor password
          </button>
        </>
      )}
    </div>
  );
}
