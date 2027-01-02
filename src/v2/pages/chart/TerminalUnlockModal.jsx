import { useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowLeft, LuCircleAlert, LuCircleCheck, LuPlus, LuShieldCheck, LuTrash2 } from 'react-icons/lu';
import {
  CUSTOM_SERVER_VALUE,
  OTHER_BROKER_ID,
  brokerDisplayName,
  brokerSelectOptions,
  resolveMt5Server,
  serverSelectOptions,
} from '../../../data/mt5Brokers';
import BrokerLogo from '../../shared/BrokerLogo';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import { IconButton } from '../../ui/IconButton';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import PasswordField from '../../ui/PasswordField';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import './terminalUnlock.css';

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
  const poolOffline = poolHealth && poolHealth.ok === false;
  const isSwitching = Boolean(activeSessionAccountId && selectedAccount && activeSessionAccountId !== selectedAccount.id);
  // Switching reuses an already-unlocked slot or the user's own active slot when the pool is full
  const noSlots = slotsFree === 0 && !activeSessionAccountId && !selectedAlreadyUnlocked;
  const showCustomServer = brokerId === OTHER_BROKER_ID || serverChoice === CUSTOM_SERVER_VALUE;

  async function handleUnlockSubmit(e) {
    e?.preventDefault?.();
    setError('');
    if (!selectedAccount) {
      setError('Select or add an MT5 account first.');
      return;
    }
    if (selectedAlreadyUnlocked && onSwitchAccount) {
      onSwitchAccount(selectedAccount.id);
      onClose();
      return;
    }
    if (!selectedHasSaved && !masterPassword) {
      setError('Enter your master password.');
      return;
    }
    if (!accepted) {
      setError('Accept the trading risk notice to continue.');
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
      setError(err?.message || 'Could not connect to MT5.');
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
      setError('Enter a name for this account.');
      return;
    }
    if (!/^\d+$/.test(cleanLogin)) {
      setError('Enter your MT5 login using numbers only.');
      return;
    }
    if (!resolvedServer) {
      setError('Select or enter your MT5 server.');
      return;
    }
    if (connectNow) {
      if (!masterPassword) {
        setError('Enter your master password to connect, or choose Save only.');
        return;
      }
      if (!accepted) {
        setError('Accept the trading risk notice to continue.');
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
          setError(`Account saved, but it couldn't connect. ${unlockErr?.message || 'Check your master password.'}`);
          return;
        }
      }

      setSelectedId(created.id);
      setView('unlock');
    } catch (err) {
      setError(err?.message || 'Could not save this MT5 account.');
    } finally {
      setSubmitting(false);
      setConnectStage('');
    }
  }

  async function handleRemoveSelected() {
    if (!selectedAccount || removing || submitting) return;
    if (!window.confirm(`Remove "${selectedAccount.label}" (${selectedAccount.login}) from your MT5 accounts?`)) {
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
    label: terminalAccounts.some((o) => o.id !== a.id && o.label === a.label) ? `${a.label} · ${a.login}` : a.label,
  }));

  const connectingMessage = connectStage === 'saving'
    ? 'This only takes a moment.'
    : elapsedSec < 3
      ? 'Starting your MT5 connection…'
      : elapsedSec < 7
        ? `Signing in to ${connectMeta.login}…`
        : 'Checking trading access and live prices…';

  const elapsedLabel = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;
  const unavailable = Boolean(poolOffline || noSlots);
  const canSwitch = selectedAlreadyUnlocked && Boolean(onSwitchAccount);
  const type = String(selectedAccount?.account_type || 'live');
  const typeLabel = ACCOUNT_TYPES.find((t) => t.id === type)?.label || type;
  const spinner = <span className="tu-spin" aria-hidden="true" />;

  const status = (
    <>
      {submitting ? (
        <div className="tu-status" role="status" aria-live="polite">
          <span className="tu-spin tu-spin--lg" aria-hidden="true" />
          <div className="tu-copy">
            <strong>{connectStage === 'saving' ? 'Saving account' : `Connecting to ${connectMeta.server || 'MT5'}`}</strong>
            <span>{connectingMessage}</span>
          </div>
          {connectStage === 'connecting' ? <span className="tu-status__time num">{elapsedLabel}</span> : null}
        </div>
      ) : null}
      {error ? (
        <div className="tu-alert" role="alert">
          <LuCircleAlert aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
    </>
  );

  const unavailableAlert = unavailable ? (
    <div className="tu-alert" role="alert">
      <LuCircleAlert aria-hidden="true" />
      <span>Trading is temporarily unavailable. Try again shortly.</span>
    </div>
  ) : null;

  const rememberCheck = (
    <label className="tu-check">
      <input
        type="checkbox"
        checked={rememberCredentials}
        onChange={(e) => setRememberCredentials(e.target.checked)}
        disabled={submitting}
      />
      <span className="tu-copy">
        <strong>Remember login</strong>
        <span>Saves your master password, encrypted, for one-click reconnect and 24/7 copy trading.</span>
      </span>
    </label>
  );

  const riskCheck = (
    <label className="tu-check tu-check--risk">
      <input
        type="checkbox"
        checked={accepted}
        onChange={(e) => setAccepted(e.target.checked)}
        disabled={submitting}
      />
      <span>I understand orders go directly to my broker account. Real spreads, slippage and risk of loss apply.</span>
    </label>
  );

  const title = view === 'add'
    ? 'Add MT5 account'
    : isSwitching
      ? 'Switch MT5 account'
      : 'Connect MT5 account';

  const footer = view === 'add' ? (
    <>
      {terminalAccounts.length > 0 ? (
        <Button className="tu-back" onClick={() => { setError(''); setView('unlock'); }} disabled={submitting}>
          <LuArrowLeft aria-hidden="true" /> Back
        </Button>
      ) : (
        <Button className="tu-back" onClick={onClose} disabled={submitting}>Cancel</Button>
      )}
      <Button onClick={(e) => void handleAddSubmit(e, { connectNow: false })} disabled={submitting}>
        Save only
      </Button>
      <Button
        variant="primary"
        type="submit"
        form="kc-add-account-form"
        disabled={submitting || unavailable}
      >
        {submitting ? spinner : null}
        {submitting ? 'Please wait…' : 'Save and connect'}
      </Button>
    </>
  ) : (
    <>
      <Button onClick={onClose} disabled={submitting}>Cancel</Button>
      <Button
        variant="primary"
        type="submit"
        form="kc-unlock-form"
        disabled={submitting || !selectedAccount || unavailable}
      >
        {submitting ? spinner : null}
        {submitting
          ? 'Connecting…'
          : canSwitch
            ? 'Switch'
            : selectedHasSaved
              ? 'Reconnect'
              : isSwitching
                ? 'Connect and switch'
                : 'Connect'}
      </Button>
    </>
  );

  return (
    <Modal open={open} onClose={submitting ? () => {} : onClose} title={title} footer={footer} className="tu-modal">
      {view === 'add' ? (
        <form
          id="kc-add-account-form"
          className="tu"
          onSubmit={(e) => void handleAddSubmit(e, { connectNow: true })}
        >
          <p className="tu-intro">This account is for trading and stays separate from your journal accounts.</p>
          {unavailableAlert}

          <div className="tu-grid">
            <Field label="Account name">
              <Input
                placeholder="e.g. Exness Gold"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                disabled={submitting}
                maxLength={60}
              />
            </Field>
            <div className="v2-field">
              <span className="v2-field__label">Account type</span>
              <Seg label="Account type" options={ACCOUNT_TYPES} value={accountType} onChange={setAccountType} />
            </div>
          </div>

          <div className="tu-grid">
            <Field label="Broker">
              <Select
                options={brokerOptions}
                value={brokerId}
                onChange={(e) => setBrokerId(e.target.value)}
                disabled={submitting}
              />
            </Field>
            <Field label="Login">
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
            <Field label="Server">
              <Select
                options={serverOptions}
                value={serverChoice}
                onChange={(e) => setServerChoice(e.target.value)}
                disabled={submitting}
              />
            </Field>
          ) : null}

          {showCustomServer ? (
            <Field label="Server name">
              <Input
                placeholder="e.g. STMarket-Live"
                value={customServer}
                onChange={(e) => setCustomServer(e.target.value)}
                disabled={submitting}
              />
            </Field>
          ) : null}

          <div className="tu-section">
            <div className="tu-field">
              <PasswordField
                label="Master password"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                autoComplete="off"
                placeholder="Enter your master password"
                disabled={submitting}
              />
              <p className="tu-hint">Needed to connect now. Leave it empty to save only.</p>
            </div>
            {rememberCheck}
          </div>

          {riskCheck}
          {status}
        </form>
      ) : (
        <form id="kc-unlock-form" className="tu" onSubmit={handleUnlockSubmit}>
          {unavailableAlert}

          <div className="tu-pick">
            <Field label="Account" className="tu-pick__field">
              <Select
                options={accountOptions}
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={submitting}
              />
            </Field>
            <Button
              className="tu-pick__add"
              onClick={() => { setError(''); setView('add'); }}
              disabled={submitting}
              aria-label="Add account"
            >
              <LuPlus aria-hidden="true" /> Add
            </Button>
          </div>

          {selectedAccount ? (
            <div className="tu-card">
              <div className="tu-card__head">
                <BrokerLogo broker={selectedAccount.broker} server={selectedAccount.server} size={28} className="tu-card__logo" />
                <div className="tu-copy">
                  <strong>{selectedAccount.broker || 'MetaTrader 5'}</strong>
                </div>
                <Badge tone={type === 'demo' ? 'neutral' : 'bad'}>{typeLabel}</Badge>
                <IconButton
                  className="tu-card__remove"
                  label="Remove account"
                  onClick={() => void handleRemoveSelected()}
                  disabled={submitting || removing}
                >
                  <LuTrash2 aria-hidden="true" />
                </IconButton>
              </div>

              <dl className="tu-card__facts">
                <div><dt>Login</dt><dd className="num">{selectedAccount.login}</dd></div>
                <div><dt>Server</dt><dd>{selectedAccount.server}</dd></div>
              </dl>

              {canSwitch ? (
                <div className="tu-card__row">
                  <LuCircleCheck className="tu-card__icon" aria-hidden="true" />
                  <div className="tu-copy">
                    <strong>Connected</strong>
                    <span>Switch without entering your password.</span>
                  </div>
                </div>
              ) : selectedHasSaved ? (
                <div className="tu-card__row">
                  <LuShieldCheck className="tu-card__icon" aria-hidden="true" />
                  <div className="tu-copy">
                    <strong>Login saved</strong>
                    <span>Your password is stored encrypted.</span>
                  </div>
                  <div className="tu-card__actions">
                    <button type="button" className="tu-link" disabled={submitting} onClick={() => setForceManualPassword(true)}>
                      Use password
                    </button>
                    {onForgetCredentials ? (
                      <button
                        type="button"
                        className="tu-link tu-link--quiet"
                        disabled={submitting}
                        onClick={() => {
                          void onForgetCredentials(selectedAccount.id);
                          setForceManualPassword(true);
                        }}
                      >
                        Forget
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {!canSwitch && !selectedHasSaved ? (
            <>
              <div className="tu-field">
                <PasswordField
                  label="Master password"
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  autoComplete="off"
                  placeholder="Enter your master password"
                  disabled={submitting}
                />
                <p className="tu-hint">Investor passwords can&apos;t place trades.</p>
              </div>
              {rememberCheck}
            </>
          ) : null}

          {riskCheck}
          {status}
        </form>
      )}
    </Modal>
  );
}
