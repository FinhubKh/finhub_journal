import { useEffect, useMemo, useState } from 'react';
import { LuLock, LuShieldAlert, LuShieldCheck } from 'react-icons/lu';
import { listInvestorCredentialsStatus } from '../../../api/investorSync';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import PasswordField from '../../ui/PasswordField';
import Select from '../../ui/Select';

/**
 * Unlock MT5 Live Trading Session modal.
 * - Pre-fills saved MT5 login & broker server from investor_credentials when available.
 * - Master password is sent once over HTTPS and wiped immediately from state after submit.
 */
export default function TerminalUnlockModal({
  open,
  onClose,
  accounts = [],
  defaultAccountId = '',
  poolHealth = null,
  onUnlock,
}) {
  const mt5Accounts = useMemo(
    () => accounts.filter((a) => String(a?.platform || 'mt5').toLowerCase() !== 'mt4'),
    [accounts],
  );

  const [accountId, setAccountId] = useState('');
  const [login, setLogin] = useState('');
  const [server, setServer] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [credsMap, setCredsMap] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Load saved login/server metadata (never passwords) when modal opens
  useEffect(() => {
    if (!open) return undefined;
    setError('');
    setMasterPassword('');
    let cancelled = false;
    listInvestorCredentialsStatus()
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        const map = {};
        for (const r of rows) {
          if (r?.trading_account_id) map[r.trading_account_id] = r;
        }
        setCredsMap(map);
      })
      .catch(() => {
        /* user may not have investor credentials yet; manual login/server still works */
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Pick initial MT5 account when opening
  useEffect(() => {
    if (!open) return;
    if (accountId && mt5Accounts.some((a) => a.id === accountId)) return;
    const preferred = mt5Accounts.find((a) => a.id === defaultAccountId)
      || mt5Accounts.find((a) => a.is_default)
      || mt5Accounts[0];
    if (preferred) setAccountId(preferred.id);
  }, [open, mt5Accounts, defaultAccountId, accountId]);

  // Sync login & server fields whenever selected account or loaded metadata updates
  useEffect(() => {
    if (!open || !accountId) return;
    const cred = credsMap[accountId];
    const acc = mt5Accounts.find((a) => a.id === accountId);
    setLogin(cred?.login ? String(cred.login) : (acc?.mt_login ? String(acc.mt_login) : ''));
    setServer(cred?.broker_server || acc?.metaapi_server || '');
  }, [open, accountId, credsMap, mt5Accounts]);

  const slotsFree = poolHealth?.ok ? Number(poolHealth.available_slots ?? 0) : null;
  const slotsMax = poolHealth?.ok ? Number(poolHealth.max_slots ?? 4) : 4;
  const poolOffline = poolHealth && poolHealth.ok === false;
  const noSlots = slotsFree === 0;

  async function handleSubmit(e) {
    e?.preventDefault?.();
    setError('');
    if (!accountId) {
      setError('Create or select an MT5 trading account first in Accounts.');
      return;
    }
    if (!String(login).trim() || !/^\d+$/.test(String(login).trim())) {
      setError('Enter your numeric MT5 account login ID.');
      return;
    }
    if (!String(server).trim()) {
      setError('Enter your exact MT5 broker server name (e.g. Exness-MT5Real7).');
      return;
    }
    if (!masterPassword) {
      setError('Enter your MT5 Master trading password (not the read-only investor password).');
      return;
    }
    if (!accepted) {
      setError('Please acknowledge the live trading risk disclaimer to unlock.');
      return;
    }

    const pwd = masterPassword;
    setMasterPassword(''); // Scrub from React input state immediately on submit
    setSubmitting(true);
    try {
      await onUnlock({
        accountId,
        login: String(login).trim(),
        server: String(server).trim(),
        masterPassword: pwd,
        acceptedDisclaimer: true,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not unlock MT5 trading session.');
    } finally {
      setSubmitting(false);
    }
  }

  const options = mt5Accounts.map((a) => ({
    value: a.id,
    label: `${a.name}${a.broker ? ` · ${a.broker}` : ''}`,
  }));

  const footer = (
    <>
      <Button onClick={onClose} disabled={submitting}>Cancel</Button>
      <Button
        variant="primary"
        type="submit"
        form="kc-unlock-form"
        disabled={submitting || !mt5Accounts.length || poolOffline || noSlots}
      >
        <LuLock aria-hidden="true" />
        {submitting ? 'Connecting MT5…' : 'Unlock & Connect MT5'}
      </Button>
    </>
  );

  return (
    <Modal open={open} onClose={submitting ? () => {} : onClose} title="Unlock Live MT5 Trading Terminal" footer={footer}>
      <form id="kc-unlock-form" className="kc-unlock" onSubmit={handleSubmit}>
        <div className={`kc-unlock__banner ${poolOffline || noSlots ? 'kc-unlock__banner--warn' : ''}`}>
          <LuShieldCheck aria-hidden="true" />
          <div>
            <strong>Session-only Master Password (RAM only)</strong>
            <p>
              Verified once inside an isolated MT5 worker and scrubbed from memory immediately. Never saved to the database, logs, or browser storage. Auto-locks when leaving Chart or after 30 min idle.
            </p>
          </div>
          {slotsFree != null ? (
            <span className={`kc-slot-pill ${noSlots ? 'kc-slot-pill--full' : ''}`}>
              {slotsFree}/{slotsMax} slots free
            </span>
          ) : null}
        </div>

        {poolOffline ? (
          <div className="kc-unlock__err" role="alert">
            <LuShieldAlert aria-hidden="true" />
            <span>The MT5 execution pool is temporarily unreachable. Try again in a few moments.</span>
          </div>
        ) : null}

        {!mt5Accounts.length ? (
          <div className="kc-unlock__err" role="alert">
            <LuShieldAlert aria-hidden="true" />
            <span>No MetaTrader 5 accounts found. Add an MT5 account under Accounts first.</span>
          </div>
        ) : (
          <>
            <Field label="Trading Account (MT5)">
              <Select
                options={options}
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                disabled={submitting}
              />
            </Field>

            <div className="kc-unlock__grid">
              <Field label="MT5 Login ID">
                <Input
                  inputMode="numeric"
                  placeholder="e.g. 261904112"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  disabled={submitting}
                />
              </Field>
              <Field label="Broker Server">
                <Input
                  placeholder="e.g. Exness-MT5Trial14"
                  value={server}
                  onChange={(e) => setServer(e.target.value)}
                  disabled={submitting}
                />
              </Field>
            </div>

            <PasswordField
              label="MT5 Master Trading Password"
              value={masterPassword}
              onChange={(e) => setMasterPassword(e.target.value)}
              autoComplete="off"
              placeholder="Enter master password (not investor password)"
              disabled={submitting}
            />

            <label className="kc-unlock__check">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                disabled={submitting}
              />
              <span>
                I understand orders execute directly on my MT5 broker account (real slippage, spread, and risk of loss apply).
              </span>
            </label>
          </>
        )}

        {error ? (
          <div className="kc-unlock__err" role="alert">
            <LuShieldAlert aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
