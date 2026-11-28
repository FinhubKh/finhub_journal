import { useEffect, useState } from 'react';
import { adminUpdateAppLimits } from '../api/admin';
import {
  LIMITS_COPY,
  RESET_LIMITS,
  appLimitsDraft,
  appLimitsPayload,
  emptyLimitsDraft,
  hasLimitOverride,
  userLimitsDraft,
  userLimitsPayload,
} from '../lib/adminLimits';

/**
 * The platform default limits form. It refills whenever `limits` changes; a save calls
 * onSaved(newLimits). `msg` is { type: 'success' | 'error', text } or null.
 */
export function useAppLimitsForm({ limits, onSaved }) {
  const [form, setForm] = useState(emptyLimitsDraft);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (!limits) return;
    setForm(appLimitsDraft(limits));
  }, [limits]);

  async function handleSave(e) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const next = await adminUpdateAppLimits(appLimitsPayload(form));
      onSaved?.(next);
      setMsg({ type: 'success', text: LIMITS_COPY.defaultsSaved });
    } catch (err) {
      setMsg({ type: 'error', text: err?.message || LIMITS_COPY.saveFailed });
    } finally {
      setBusy(false);
    }
  }

  return {
    form,
    setField: (key, value) => setForm((f) => ({ ...f, [key]: value })),
    busy,
    msg,
    handleSave,
  };
}

/**
 * One user's custom limits. `limitRow` is the user's row from the users list; the form refills
 * when its overrides change. onSaveLimits(userId, { maxTradingAccounts, maxBacktests }) saves.
 */
export function useUserLimitsForm({ userId, limitRow, onSaveLimits }) {
  const [form, setForm] = useState(emptyLimitsDraft);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const accountOverride = limitRow?.max_trading_accounts_override;
  const backtestOverride = limitRow?.max_backtests_override;

  useEffect(() => {
    setForm(userLimitsDraft(limitRow));
  }, [userId, accountOverride, backtestOverride]);

  useEffect(() => {
    setMsg(null);
  }, [userId]);

  async function save(next) {
    setMsg(null);
    setBusy(true);
    try {
      await onSaveLimits(userId, next);
      setMsg({ type: 'success', text: LIMITS_COPY.userSaved });
    } catch (e) {
      setMsg({ type: 'error', text: e?.message || LIMITS_COPY.saveFailed });
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    let next;
    try {
      next = userLimitsPayload(form);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
      return;
    }
    await save(next);
  }

  return {
    form,
    setField: (key, value) => setForm((f) => ({ ...f, [key]: value })),
    busy,
    msg,
    hasOverride: hasLimitOverride(limitRow),
    handleSave,
    resetToDefault: () => save(RESET_LIMITS),
  };
}
