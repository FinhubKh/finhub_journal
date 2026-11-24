import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { fetchTradingAccounts } from '../api';
import { deleteCompoundingAccount, fetchCompoundingAccounts, insertCompoundingAccount } from '../api/compounding';
import { newPlanPayload } from '../lib/compounding/planForm';

/** Compounding plans + trading accounts (for linking), shared by classic and v2. */
export function useCompoundingPlans() {
  const [plans, setPlans] = useState([]);
  const [tradingAccounts, setTradingAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [list, trading] = await Promise.all([
        fetchCompoundingAccounts(),
        fetchTradingAccounts().catch(() => []),
      ]);
      setPlans(list);
      setTradingAccounts(trading);
    } catch (e) {
      toast.error(e?.message || 'Failed to load compounding plans');
      setPlans([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const linkedNames = useMemo(() => new Map(tradingAccounts.map((a) => [a.id, a.name])), [tradingAccounts]);

  /** values from validatePlanForm. Resolves the created plan, or null on failure (toasted). */
  const create = useCallback(async (values) => {
    try {
      const created = await insertCompoundingAccount(newPlanPayload(values));
      if (!created) throw new Error('Failed to create plan');
      toast.success('Compounding plan created');
      return created;
    } catch (e) {
      toast.error(e?.message || 'Failed to create plan');
      return null;
    }
  }, []);

  /** Deletes without asking (callers confirm). Resolves true on success. */
  const remove = useCallback(async (plan) => {
    try {
      await deleteCompoundingAccount(plan.id);
      toast.success('Plan deleted');
      await reload();
      return true;
    } catch (e) {
      toast.error(e?.message || 'Delete failed');
      return false;
    }
  }, [reload]);

  return { plans, tradingAccounts, linkedNames, loading, reload, create, remove };
}
