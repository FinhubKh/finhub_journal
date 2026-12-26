import { useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowLeft, LuLock, LuPlus, LuShieldAlert, LuShieldCheck, LuTrash2 } from 'react-icons/lu';
import {
  CUSTOM_SERVER_VALUE,
  OTHER_BROKER_ID,
  brokerDisplayName,
  brokerSelectOptions,
  resolveMt5Server,
  serverSelectOptions,
} from '../../../data/mt5Brokers';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import { IconButton } from '../../ui/IconButton';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import PasswordField from '../../ui/PasswordField';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';

const ACCOUNT_TYPES = [
  { id: 'live', label: 'Live' },
  { id: 'demo', label: 'Demo' },
  { id: 'prop', label: 'Prop' },
];

/**
 * Standalone MT5 Trade Account modal (100% separate from Journal accounts).
 * Supports two seamless flows:
 * 1. Unlock / Switch any saved MT5 Trade Account (Master password stays RAM-only).
 * 2. Add a new MT5 Trade Account right inside the terminal (Save only or Save & Connect in one step).
 */
export default function TerminalUnlockModal({
  open,
  onClose,
  mode = 'unlock', // 'unlock' | 'add'
  initialAccountId = '',
  activeSessionAccountId = '',
  unlockedSessions = {},
  terminalAccounts = [],
  poolHealth = null,
  onAddAccount,
  onRemoveAccount,
  onSwitchAccount = null,
  onForgetCredentials = null,
  onUnlock,
}) {
  const [view, setView] = useState('unlock'); // 'unlock' | 'add'
  const [selectedId, setSelectedId] = useState('');

  // Add-account fields
  const [label, setLabel] = useState('');
  const [accountType, setAccountType] = useState('live');
  const [brokerId, setBrokerId] = useState('exness');
  const [serverChoice, setServerChoice] = useState('');
  const [customServer, setCustomServer] = useState('');
  const [newLogin, setNewLogin] = useState('');

  // Session unlock & opt-in encrypted remember-login fields
  const [masterPassword, setMasterPassword] = useState('');
  const [rememberCredentials, setRememberCredentials] = useState(true);
  const [forceManualPassword, setForceManualPassword] = useState(false);
  const [accepted, setAccepted] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [connectStage, setConnectStage] = useState(''); // '' | 'saving' | 'connecting'
  const [connectMeta, setConnectMeta] = useState({ login: '', server: '' });
  const [elapsedSec, setElapsedSec] = useState(0);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const wasOpenRef = useRef(false);

  const brokerOptions = useMemo(() => brokerSelectOptions(), []);
  const serverOptions = useMemo(() => serverSelectOptions(brokerId, 'mt5'), [brokerId]);

  // Reset modal view & scrub password ONLY when transitioning closed -> open (never mid-submit!)
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setError('');
    setMasterPassword('');
    setForceManualPassword(false);
    setConnectStage('');
    setElapsedSec(0);
    const wantAdd = mode === 'add' || terminalAccounts.length === 0;
    setView(wantAdd ? 'add' : 'unlock');
    if (wantAdd) {
      setLabel('');
      setAccountType('live');
      setBrokerId('exness');
      setCustomServer('');
      setNewLogin('');
    }
    const target = terminalAccounts.find((a) => a.id === initialAccountId)
      || terminalAccounts.find((a) => a.id !== activeSessionAccountId)
      || terminalAccounts[0];
    setSelectedId(target?.id || '');
  }, [open, mode, initialAccountId, activeSessionAccountId, terminalAccounts]);

  // Live elapsed timer while MT5 trade slot is connecting
  useEffect(() => {
    if (!submitting || connectStage !== 'connecting') {
      setElapsedSec(0);
      return undefined;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [submitting, connectStage]);

  // Default server option whenever broker changes
  useEffect(() => {
    if (!serverOptions.length) {
      setServerChoice(CUSTOM_SERVER_VALUE);
      return;
    }
    if (!serverOptions.some((o) => o.value === serverChoice)) {
      setServerChoice(serverOptions[0].value);
    }
  }, [serverOptions, serverChoice]);

  const selectedAccount = useMemo(
    () => terminalAccounts.find((a) => a.id === selectedId) || null,
    [terminalAccounts, selectedId],
  );
  const selectedAlreadyUnlocked = Boolean(selectedAccount && unlockedSessions?.[selectedAccount.id]?.token);
  const selectedHasSaved = Boolean(selectedAccount?.has_saved_credentials) && !forceManualPassword;

  const slotsFree = poolHealth?.ok ? Number(poolHealth.available_slots ?? 0) : null;
  const slotsMax = poolHealth?.ok ? Number(poolHealth.max_slots ?? 4) : 4;
  const poolOffline = poolHealth && poolHealth.ok === false;
  const isSwitching = Boolean(activeSessionAccountId && selectedAccount && activeSessionAccountId !== selectedAccount.id);
  // Switching reuses an already-unlocked slot or the user's own active slot when the pool is full
  const noSlots = slotsFree === 0 && !activeSessionAccountId && !selectedAlreadyUnlocked;
  const showCustomServer = brokerId === OTHER_BROKER_ID || serverChoice === CUSTOM_SERVER_VALUE;

  async function handleUnlockSubmit(e) {
    e?.preventDefault?.();
    setError('');
    if (!selectedAccount) {
      setError('Select or add an MT5 Trade Account first.');
      return;
    }
    if (selectedAlreadyUnlocked && onSwitchAccount) {
      onSwitchAccount(selectedAccount.id);
      onClose();
      return;
    }
    if (!selectedHasSaved && !masterPassword) {
      setError('Enter your MT5 Master trading password (not the read-only investor password).');
      return;
    }
    if (!accepted) {
      setError('Please acknowledge the live trading risk disclaimer to unlock.');
      return;
    }

    const pwd = masterPassword;
    setMasterPassword('');
    setSubmitting(true);
    setConnectMeta({ login: selectedAccount.login, server: selectedAccount.server });
    setConnectStage('connecting');
    try {
      await onUnlock({
        terminalAccountId: selectedAccount.id,
        login: selectedAccount.login,
        server: selectedAccount.server,
        masterPassword: selectedHasSaved ? '' : pwd,
        acceptedDisclaimer: true,
        rememberCredentials: !selectedHasSaved && rememberCredentials,
        useSavedCredentials: selectedHasSaved,
      });
      onClose();
    } catch (err) {
      if (selectedHasSaved) {
        setForceManualPassword(true);
      }
      setError(err?.message || 'Could not unlock MT5 trading session.');
    } finally {
      setSubmitting(false);
      setConnectStage('');
    }
  }

  async function handleAddSubmit(e, { connectNow = false } = {}) {
    e?.preventDefault?.();
    setError('');
    const cleanLabel = label.trim();
    const cleanLogin = newLogin.trim();
    const resolvedServer = resolveMt5Server(brokerId, serverChoice, customServer);
    const brokerName = brokerId === OTHER_BROKER_ID ? '' : brokerDisplayName(brokerId);

    if (!cleanLabel) {
      setError('Give this MT5 Trade Account a short name (e.g. Exness Gold Live).');
      return;
    }
    if (!/^\d+$/.test(cleanLogin)) {
      setError('Enter your numeric MT5 account login ID.');
      return;
    }
    if (!resolvedServer) {
      setError('Select or enter your exact MT5 broker server name.');
      return;
    }
    if (connectNow) {
      if (!masterPassword) {
        setError('Enter your MT5 Master trading password to connect now, or click "Save Only".');
        return;
      }
      if (!accepted) {
        setError('Please acknowledge the live trading risk disclaimer to connect.');
        return;
      }
    }

    const pwd = masterPassword;
    setMasterPassword('');
    setSubmitting(true);
    setConnectMeta({ login: cleanLogin, server: resolvedServer });
    setConnectStage('saving');
    try {
      const created = await onAddAccount({
        label: cleanLabel,
        broker: brokerName,
        server: resolvedServer,
        login: cleanLogin,
        accountType,
      });

      if (connectNow && created?.id) {
        setConnectStage('connecting');
        try {
          await onUnlock({
            terminalAccountId: created.id,
            login: created.login,
            server: created.server,
            masterPassword: pwd,
            acceptedDisclaimer: true,
            rememberCredentials,
          });
          onClose();
          return;
        } catch (unlockErr) {
          // Account was saved cleanly; drop to unlock view pre-selected so user can retry password
          setSelectedId(created.id);
          setView('unlock');
          setError(`Account saved, but MT5 login failed: ${unlockErr?.message || 'check master password'}`);
          return;
        }
      }

      setSelectedId(created.id);
      setView('unlock');
    } catch (err) {
      setError(err?.message || 'Could not save MT5 Trade Account.');
    } finally {
      setSubmitting(false);
      setConnectStage('');
    }
  }

  async function handleRemoveSelected() {
    if (!selectedAccount || removing || submitting) return;
    if (!window.confirm(`Remove "${selectedAccount.label}" (${selectedAccount.login}) from your MT5 Trade Accounts?`)) {
      return;
    }
    setRemoving(true);
    setError('');
    try {
      await onRemoveAccount(selectedAccount.id);
      const remaining = terminalAccounts.filter((a) => a.id !== selectedAccount.id);
      if (!remaining.length) {
        setSelectedId('');
        setView('add');
      } else {
        setSelectedId(remaining[0].id);
      }
    } catch (err) {
      setError(err?.message || 'Could not remove account.');
    } finally {
      setRemoving(false);
    }
  }

  const accountOptions = terminalAccounts.map((a) => ({
    value: a.id,
    label: `${a.label} · ${a.login} (${String(a.account_type || 'live').toUpperCase()})`,
  }));

  const connectingMessage = connectStage === 'saving'
    ? 'Saving MT5 Trade Account…'
    : elapsedSec < 3
      ? 'Booting isolated MT5 trade slot…'
      : elapsedSec < 7
        ? `Authenticating login ${connectMeta.login} with ${connectMeta.server}…`
        : 'Verifying Master trading permissions & live quotes…';

  const elapsedLabel = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;

  const connectingBanner = submitting ? (
    <div className="kc-connecting" role="status" aria-live="polite">
      <div className="kc-connecting__row">
        <span className="kc-spin kc-spin--lg" aria-hidden="true" />
        <div className="kc-connecting__copy">
          <strong>{connectStage === 'saving' ? 'Saving Trade Account…' : `Connecting to ${connectMeta.server || 'MT5'}…`}</strong>
          <span>{connectingMessage}</span>
        </div>
        {connectStage === 'connecting' ? (
          <span className="kc-connecting__time">{elapsedLabel}</span>
        ) : null}
      </div>
      <div className="kc-progress" aria-hidden="true">
        <div className="kc-progress__bar" />
      </div>
    </div>
  ) : null;

  const title = view === 'add'
    ? 'Add MT5 Trade Account'
    : isSwitching
      ? 'Switch MT5 Trade Account'
      : 'Unlock MT5 Trading Terminal';

  const footer = view === 'add' ? (
    <>
      {terminalAccounts.length > 0 ? (
        <Button onClick={() => { setError(''); setView('unlock'); }} disabled={submitting}>
          <LuArrowLeft aria-hidden="true" /> Back
        </Button>
      ) : (
        <Button onClick={onClose} disabled={submitting}>Cancel</Button>
      )}
      <Button
        onClick={(e) => void handleAddSubmit(e, { connectNow: false })}
        disabled={submitting}
      >
        {submitting && connectStage === 'saving' ? (
          <>
            <span className="kc-spin" aria-hidden="true" /> Saving…
          </>
        ) : 'Save Only'}
      </Button>
      <Button
        variant="primary"
        type="submit"
        form="kc-add-account-form"
        disabled={submitting || poolOffline || noSlots}
      >
        {submitting ? <span className="kc-spin" aria-hidden="true" /> : <LuLock aria-hidden="true" />}
        {submitting ? 'Connecting MT5…' : 'Save & Connect MT5'}
      </Button>
    </>
  ) : (
    <>
      <Button onClick={onClose} disabled={submitting}>Cancel</Button>
      <Button
        variant="primary"
        type="submit"
        form="kc-unlock-form"
        disabled={submitting || !selectedAccount || poolOffline || noSlots}
      >
        {submitting ? <span className="kc-spin" aria-hidden="true" /> : <LuLock aria-hidden="true" />}
        {submitting
          ? 'Connecting MT5…'
          : selectedAlreadyUnlocked && onSwitchAccount
            ? 'Switch Instantly'
            : selectedHasSaved
              ? '1-Click Reconnect'
              : isSwitching
                ? 'Unlock & Switch MT5'
                : 'Unlock & Connect MT5'}
      </Button>
    </>
  );

  return (
    <Modal open={open} onClose={submitting ? () => {} : onClose} title={title} footer={footer}>
      {view === 'add' ? (
        <form
          id="kc-add-account-form"
          className="kc-unlock"
          onSubmit={(e) => void handleAddSubmit(e, { connectNow: true })}
        >
          <div className="kc-unlock__banner">
            <LuShieldCheck aria-hidden="true" />
            <div>
              <strong>Separate from Journal Accounts</strong>
              <p>
                Trade Accounts are saved exclusively for live execution on the Trade Terminal. Only Login &amp; Server are saved — Master Passwords are never stored.
              </p>
            </div>
          </div>

          <div className="kc-unlock__grid">
            <Field label="Account Name">
              <Input
                placeholder="e.g. Exness Gold Live"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                disabled={submitting}
                maxLength={60}
              />
            </Field>
            <div className="v2-field">
              <span className="v2-field__label">Account Type</span>
              <Seg label="Account type" options={ACCOUNT_TYPES} value={accountType} onChange={setAccountType} />
            </div>
          </div>

          <div className="kc-unlock__grid">
            <Field label="MT5 Broker">
              <Select
                options={brokerOptions}
                value={brokerId}
                onChange={(e) => setBrokerId(e.target.value)}
                disabled={submitting}
              />
            </Field>
            <Field label="MT5 Login ID">
              <Input
                inputMode="numeric"
                placeholder="e.g. 261904112"
                value={newLogin}
                onChange={(e) => setNewLogin(e.target.value)}
                disabled={submitting}
              />
            </Field>
          </div>

          {brokerId !== OTHER_BROKER_ID ? (
            <Field label="MT5 Broker Server">
              <Select
                options={serverOptions}
                value={serverChoice}
                onChange={(e) => setServerChoice(e.target.value)}
                disabled={submitting}
              />
            </Field>
          ) : null}

          {showCustomServer ? (
            <Field label="Exact MT5 Server Name">
              <Input
                placeholder="e.g. STMarket-Live or ATFXGM-Live3"
                value={customServer}
                onChange={(e) => setCustomServer(e.target.value)}
                disabled={submitting}
              />
            </Field>
          ) : null}

          <div className="kc-unlock__divider">Optional: Unlock immediately</div>

          <PasswordField
            label="MT5 Master Trading Password"
            value={masterPassword}
            onChange={(e) => setMasterPassword(e.target.value)}
            autoComplete="off"
            placeholder="Leave empty to Save Only, or enter to connect now"
            disabled={submitting}
          />

          <label className="kc-unlock__check">
            <input
              type="checkbox"
              checked={rememberCredentials}
              onChange={(e) => setRememberCredentials(e.target.checked)}
              disabled={submitting}
            />
            <span>
              Remember login (AES-256 encrypted on bridge) for instant 1-click reconnect later.
            </span>
          </label>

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

          {connectingBanner}

          {error ? (
            <div className="kc-unlock__err" role="alert">
              <LuShieldAlert aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}
        </form>
      ) : (
        <form id="kc-unlock-form" className="kc-unlock" onSubmit={handleUnlockSubmit}>
          <div className={`kc-unlock__banner ${poolOffline || noSlots ? 'kc-unlock__banner--warn' : ''}`}>
            <LuShieldCheck aria-hidden="true" />
            <div>
              <strong>Persistent Multi-Account Sessions</strong>
              <p>
                Unlocked accounts stay connected across tab switches so switching between them is instant. Optional saved logins are AES-256 encrypted server-side.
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
              <span>The MT5 execution pool is temporarily unreachable. Try again shortly.</span>
            </div>
          ) : null}

          <div className="kc-unlock__pickrow">
            <Field label="MT5 Trade Account" className="kc-unlock__pickfield">
              <Select
                options={accountOptions}
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={submitting}
              />
            </Field>
            <Button
              className="kc-unlock__addbtn"
              onClick={() => { setError(''); setView('add'); }}
              disabled={submitting}
              title="Add another MT5 Trade Account"
            >
              <LuPlus aria-hidden="true" /> Add
            </Button>
            {selectedAccount ? (
              <IconButton
                label="Remove saved MT5 Trade Account"
                onClick={() => void handleRemoveSelected()}
                disabled={submitting || removing}
              >
                <LuTrash2 aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>

          {selectedAccount ? (
            <div className="kc-unlock__meta">
              <span>{selectedAccount.broker || 'MT5'}</span>
              <span>Login <strong>{selectedAccount.login}</strong></span>
              <span>Server <strong>{selectedAccount.server}</strong></span>
              <span className={`kc-mode-pill ${selectedAccount.account_type === 'demo' ? 'kc-mode-pill--demo' : 'kc-mode-pill--live'}`}>
                {String(selectedAccount.account_type || 'live').toUpperCase()}
              </span>
            </div>
          ) : null}

          {selectedAlreadyUnlocked && onSwitchAccount ? (
            <div className="kc-unlock__banner">
              <LuShieldCheck aria-hidden="true" />
              <div>
                <strong>Already connected in your session pool</strong>
                <p>Click Switch Instantly below — no password needed and your other unlocked accounts stay live.</p>
              </div>
            </div>
          ) : selectedHasSaved ? (
            <div className="kc-unlock__banner">
              <LuShieldCheck aria-hidden="true" />
              <div>
                <strong>Saved encrypted login ready</strong>
                <p>
                  Reconnect in 1 click without retyping your password.{' '}
                  <button
                    type="button"
                    className="kc-ticket__link"
                    onClick={() => setForceManualPassword(true)}
                  >
                    Enter password
                  </button>
                  {onForgetCredentials ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        className="kc-ticket__link"
                        onClick={() => {
                          void onForgetCredentials(selectedAccount.id);
                          setForceManualPassword(true);
                        }}
                      >
                        Forget saved
                      </button>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
          ) : (
            <>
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
                  checked={rememberCredentials}
                  onChange={(e) => setRememberCredentials(e.target.checked)}
                  disabled={submitting}
                />
                <span>
                  Remember login (AES-256 encrypted on bridge) for 1-click reconnect across sessions.
                </span>
              </label>
            </>
          )}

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

          {connectingBanner}

          {error ? (
            <div className="kc-unlock__err" role="alert">
              <LuShieldAlert aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}
        </form>
      )}
    </Modal>
  );
}
