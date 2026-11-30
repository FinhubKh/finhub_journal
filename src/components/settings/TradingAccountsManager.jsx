import { useEffect } from 'react';
import { useAccountForm } from '../../hooks/useAccountForm';
import {
  ACCOUNT_TYPES,
  PNL_DENOMINATIONS,
  PLATFORMS,
  RISK_TRACK_OPTIONS,
  platformLabel,
} from '../../lib/accounts';
import { accountReviewRows } from '../../lib/accountForm';
import { SIAC_ENABLED } from '../../lib/siacView';
import { stepProgress } from '../../lib/stepProgress';
import {
  btnGhost, btnPrimary, card, input, label, msgError, msgSuccess, select,
} from '../../lib/ui';
import CustomDropdown from '../common/CustomDropdown';
import PasswordInput from '../common/PasswordInput';
import BrokerServerFields from './BrokerServerFields';

/** Form dropdowns should match text inputs, not toolbar pills. */
const formSelectBtn = `${select} inline-flex items-center justify-between gap-2 text-left font-normal`;

const CENT_HELPER = (
  <p className="text-xs text-zinc-500 dark:text-zinc-400">
    Choose <strong className="font-medium text-zinc-600 dark:text-zinc-300">Cent account</strong> if your broker shows PnL in cents (e.g. USC).
    Sync stores the same numbers MetaTrader shows; switching Cent ↔ USD automatically rescales existing trades (×100 / ÷100).
  </p>
);

function AccountFormFields({ form, setField }) {
  return (
    <div className="space-y-3">
      <div>
        <label className={label}>Account name</label>
        <input
          className={input}
          placeholder="e.g. FTMO Cent, Personal"
          value={form.name}
          onChange={(e) => setField('name', e.target.value)}
          autoFocus
        />
      </div>
      <div>
        <label className={label}>Platform</label>
        <CustomDropdown
          className="w-full"
          menuClassName="w-full"
          buttonClassName={formSelectBtn}
          value={form.platform || 'mt5'}
          onChange={(v) => setField('platform', v)}
          options={PLATFORMS}
        />
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          Syncs with your read-only investor password — nothing to install.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className={label}>Type</label>
          <CustomDropdown
            className="w-full"
            menuClassName="w-full"
            buttonClassName={formSelectBtn}
            value={form.accountType}
            onChange={(v) => setField('accountType', v)}
            options={ACCOUNT_TYPES}
          />
        </div>
        <div>
          <label className={label}>Account currency</label>
          <CustomDropdown
            className="w-full"
            menuClassName="w-full"
            buttonClassName={formSelectBtn}
            value={form.pnlDenomination}
            onChange={(v) => setField('pnlDenomination', v)}
            options={PNL_DENOMINATIONS}
          />
        </div>
      </div>
      {CENT_HELPER}
      {SIAC_ENABLED ? (
        <div>
          <label className={label}>Risk track (optional)</label>
          <CustomDropdown
            className="w-full"
            menuClassName="w-full"
            buttonClassName={formSelectBtn}
            value={form.riskTrack || ''}
            onChange={(v) => setField('riskTrack', v)}
            options={RISK_TRACK_OPTIONS}
            placeholder="Not set"
            ariaLabel="Risk track"
          />
          <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            Master or EA eligibility is auto-checked from journal history. You can change this later.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function CreateStepProgress({ steps, index }) {
  const progress = stepProgress(index, steps.length);
  return (
    <div className="mb-4 space-y-2">
      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
        <span>{progress.label}</span>
        <span>{progress.percent}</span>
      </div>
      <div className="flex gap-1.5">
        {steps.map((s, i) => (
          <div
            key={s.id}
            className={`h-1.5 flex-1 rounded-full transition ${
              i <= index ? 'bg-violet-600' : 'bg-zinc-200 dark:bg-zinc-800'
            }`}
            title={s.title}
          />
        ))}
      </div>
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{steps[index]?.title}</p>
      {steps[index]?.hint ? (
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">{steps[index].hint}</p>
      ) : null}
    </div>
  );
}

function ReviewStep({ form }) {
  const row = 'flex justify-between gap-3';
  const dt = 'text-zinc-500 dark:text-zinc-400';
  const dd = 'font-medium text-zinc-900 dark:text-zinc-100';
  return (
    <dl className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm dark:border-zinc-800 dark:bg-zinc-900/80">
      {accountReviewRows(form).map((r) => (
        <div key={r.label} className={row}>
          <dt className={dt}>{r.label}</dt>
          {r.truncate ? (
            <dd className={`max-w-[60%] truncate ${dd}`} title={r.title}>
              {r.value}
            </dd>
          ) : (
            <dd className={dd}>{r.value}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export function AccountFormModal({ mode, account, tradingAccounts, onClose, onSaved }) {
  const {
    isEdit, form, setField, applyBrokerFields, steps, step, stepIndex, isLastCreateStep,
    busy, msg, goNext, goBack, handleSubmit,
  } = useAccountForm({ mode, account, tradingAccounts, onClose, onSaved });

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    function onKey(e) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={() => { if (!busy) onClose(); }}
    >
      <div
        className={`${card} w-full max-w-lg shadow-xl`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-form-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
          <h2 id="account-form-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {isEdit ? `Edit account — ${account.name}` : 'New trading account'}
          </h2>
          <button className={btnGhost} type="button" disabled={busy} onClick={onClose}>Close</button>
        </div>
        <form className="px-5 py-4" onSubmit={handleSubmit}>
          {isEdit ? (
            <AccountFormFields form={form} setField={setField} />
          ) : (
            <>
              <CreateStepProgress steps={steps} index={stepIndex} />
              {step?.id === 'basics' ? (
                <div className="space-y-3">
                  <div>
                    <label className={label}>Account name</label>
                    <input
                      className={input}
                      placeholder="e.g. ST Markets Live, Personal"
                      value={form.name}
                      onChange={(e) => setField('name', e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className={label}>Platform</label>
                    <CustomDropdown
                      className="w-full"
                      menuClassName="w-full"
                      buttonClassName={formSelectBtn}
                      value={form.platform || 'mt5'}
                      onChange={(v) => setField('platform', v)}
                      options={PLATFORMS}
                    />
                    <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Syncs with your read-only investor password — nothing to install, your PC can be off.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={label}>Type</label>
                      <CustomDropdown
                        className="w-full"
                        menuClassName="w-full"
                        buttonClassName={formSelectBtn}
                        value={form.accountType}
                        onChange={(v) => setField('accountType', v)}
                        options={ACCOUNT_TYPES}
                      />
                    </div>
                    <div>
                      <label className={label}>Account currency</label>
                      <CustomDropdown
                        className="w-full"
                        menuClassName="w-full"
                        buttonClassName={formSelectBtn}
                        value={form.pnlDenomination}
                        onChange={(v) => setField('pnlDenomination', v)}
                        options={PNL_DENOMINATIONS}
                      />
                    </div>
                  </div>
                  {CENT_HELPER}
                  {SIAC_ENABLED ? (
                    <div>
                      <label className={label}>Risk track (optional)</label>
                      <CustomDropdown
                        className="w-full"
                        menuClassName="w-full"
                        buttonClassName={formSelectBtn}
                        value={form.riskTrack || ''}
                        onChange={(v) => setField('riskTrack', v)}
                        options={RISK_TRACK_OPTIONS}
                        placeholder="Not set"
                        ariaLabel="Risk track"
                      />
                      <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        Master or EA eligibility is auto-checked from journal history. You can change this later.
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {step?.id === 'broker' ? (
                <BrokerServerFields
                  mode="broker"
                  platform={form.platform}
                  brokerId={form.brokerId}
                  serverChoice={form.serverChoice}
                  customServer={form.customServer}
                  onChange={applyBrokerFields}
                />
              ) : null}
              {step?.id === 'server' ? (
                <BrokerServerFields
                  mode="server"
                  platform={form.platform}
                  brokerId={form.brokerId}
                  serverChoice={form.serverChoice}
                  customServer={form.customServer}
                  onChange={applyBrokerFields}
                />
              ) : null}
              {step?.id === 'credentials' ? (
                <div className="space-y-3">
                  <div>
                    <label className={label}>Platform</label>
                    <CustomDropdown
                      className="w-full"
                      menuClassName="w-full"
                      buttonClassName={formSelectBtn}
                      value={form.platform || 'mt5'}
                      onChange={(v) => setField('platform', v)}
                      options={PLATFORMS}
                    />
                  </div>
                  <div>
                    <label className={label}>{platformLabel(form.platform)} login</label>
                    <input
                      className={input}
                      placeholder={`${platformLabel(form.platform)} login number`}
                      value={form.mt5Login}
                      onChange={(e) => setField('mt5Login', e.target.value)}
                      inputMode="numeric"
                      autoComplete="off"
                      autoFocus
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
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    We encrypt the password before storing it.
                  </p>
                </div>
              ) : null}
              {step?.id === 'review' ? <ReviewStep form={form} /> : null}
            </>
          )}
          {msg && <p className={`mt-3 ${msg.type === 'error' ? msgError : msgSuccess}`}>{msg.text}</p>}
          <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
            <div>
              {!isEdit && stepIndex > 0 ? (
                <button className={btnGhost} type="button" disabled={busy} onClick={goBack}>
                  Back
                </button>
              ) : (
                <button className={btnGhost} type="button" disabled={busy} onClick={onClose}>
                  Cancel
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {!isEdit && !isLastCreateStep ? (
                <button className={btnPrimary} type="button" disabled={busy} onClick={goNext}>
                  Continue
                </button>
              ) : (
                <button className={btnPrimary} type="submit" disabled={busy}>
                  {busy
                    ? (isEdit ? 'Saving...' : 'Verifying...')
                    : isEdit ? 'Save changes' : 'Create account'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
