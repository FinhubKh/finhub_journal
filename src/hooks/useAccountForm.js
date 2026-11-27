import { useCallback, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  connectAndVerifyInvestorCredentials,
  insertTradingAccount,
  recalculateTradesForDenomination,
  refreshAccountRiskEligibility,
  updateTradingAccount,
} from '../api';
import { useAppData } from '../context/AppDataContext';
import { useDialog } from '../context/DialogContext';
import {
  ACCOUNT_FORM_COPY,
  EMPTY_ACCOUNT_FORM,
  accountInsertBody,
  accountLimitError,
  accountSaveError,
  accountSubmitError,
  accountToForm,
  adjustedTradesNotice,
  createWizardSteps,
  currencyChangePrompt,
  denominationChange,
  currencySaveNeeded,
  firstInvalidStep,
  splitAccountUpdate,
  validateAccountStep,
  wizardCredentials,
} from '../lib/accountForm';
import { pickBrokerFields, withPlatform } from '../lib/brokerServer';

/**
 * Add (5-step wizard) / edit trading-account form. `handleSubmit` is the form's onSubmit: on a
 * wizard step before Review it moves on, on Review or in edit mode it saves.
 * The currency confirm and the "Account saved" notice use useDialog(), so classic gets AppDialog
 * and v2 the glass dialog.
 */
export function useAccountForm({ mode, account, tradingAccounts, onClose, onSaved }) {
  const { alert, confirm } = useDialog();
  const { limits } = useAppData();
  const isEdit = mode === 'edit';
  const [form, setForm] = useState(() => (isEdit ? accountToForm(account) : { ...EMPTY_ACCOUNT_FORM }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { type: 'error', text }
  const [stepIndex, setStepIndex] = useState(0);
  // The currency the stored trades are in. It moves as soon as a rescale succeeds, so a retry
  // after a failed account update does not rescale them a second time.
  const tradesDenomRef = useRef(isEdit ? account?.pnl_denomination : null);
  // What the account row has stored; moves only after the currency save succeeds.
  const rowDenomRef = useRef(isEdit ? account?.pnl_denomination : null);
  const adjustedRef = useRef(0);

  const steps = isEdit ? [] : createWizardSteps(form.platform);
  const step = steps[stepIndex] || null;

  /** A platform change also moves the server to one the new platform lists, on any step. */
  const setField = useCallback((key, value) => {
    setForm((f) => (key === 'platform' ? withPlatform(f, value) : { ...f, [key]: value }));
  }, []);

  const applyBrokerFields = useCallback((next) => {
    setForm((f) => ({ ...f, ...pickBrokerFields(next) }));
  }, []);

  function goNext() {
    const err = validateAccountStep(step?.id, form);
    if (err) {
      setMsg({ type: 'error', text: err });
      return;
    }
    setMsg(null);
    setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  }

  function goBack() {
    setMsg(null);
    setStepIndex((i) => Math.max(i - 1, 0));
  }

  async function saveEdit() {
    const change = denominationChange(tradesDenomRef.current, form.pnlDenomination);
    if (change.changed && !(await confirm(currencyChangePrompt(change.to)))) return;
    const { details, currency } = splitAccountUpdate(form);
    // Details first: a likely failure (duplicate name → slug conflict) happens before any rescale,
    // so closing and reopening the form can never rescale the same trades twice.
    await updateTradingAccount(account.id, details);
    const adjusted = await recalculateTradesForDenomination(
      { id: account.id, name: form.name.trim() },
      change.from,
      change.to,
    );
    tradesDenomRef.current = change.to;
    adjustedRef.current += adjusted || 0;
    if (currencySaveNeeded(rowDenomRef.current, currency.pnl_denomination)) {
      await updateTradingAccount(account.id, currency);
      rowDenomRef.current = currency.pnl_denomination;
    }
    await refreshAccountRiskEligibility([account.id]).catch(() => {});
    await onSaved();
    onClose();
    // A retry rescales nothing, so report the trades adjusted across attempts.
    const notice = adjustedTradesNotice(adjustedRef.current);
    adjustedRef.current = 0;
    if (notice) await alert(notice);
  }

  async function create() {
    if (tradingAccounts.length >= limits.maxTradingAccounts) {
      throw new Error(accountLimitError(limits.maxTradingAccounts));
    }
    const created = await insertTradingAccount(accountInsertBody(form, tradingAccounts.length));
    const row = Array.isArray(created) ? created[0] : created;
    if (!row?.id) throw new Error(ACCOUNT_FORM_COPY.noId);
    await refreshAccountRiskEligibility([row.id]).catch(() => {});
    try {
      await connectAndVerifyInvestorCredentials(wizardCredentials(form, row.id));
      toast.success(ACCOUNT_FORM_COPY.verified);
    } catch (verifyErr) {
      toast.warn(verifyErr.message || ACCOUNT_FORM_COPY.verifyFailed);
    }
    await onSaved();
    onClose();
  }

  async function handleSubmit(e) {
    e?.preventDefault();
    if (!isEdit) {
      if (step?.id !== 'review') {
        goNext();
        return;
      }
      const invalid = firstInvalidStep(steps, form);
      if (invalid) {
        setMsg({ type: 'error', text: invalid.error });
        setStepIndex(invalid.index);
        return;
      }
    }
    const err = accountSubmitError(form, isEdit);
    if (err) {
      setMsg({ type: 'error', text: err });
      return;
    }

    setBusy(true);
    setMsg(null);
    try {
      if (isEdit) await saveEdit();
      else await create();
    } catch (saveErr) {
      setMsg({ type: 'error', text: accountSaveError(saveErr, isEdit) });
    } finally {
      setBusy(false);
    }
  }

  return {
    isEdit,
    form,
    setField,
    applyBrokerFields,
    steps,
    step,
    stepIndex,
    isLastCreateStep: !isEdit && step?.id === 'review',
    busy,
    msg,
    goNext,
    goBack,
    handleSubmit,
  };
}
