import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  adminDeleteTeam,
  adminDeleteTradingAccount,
  adminDeleteUser,
  adminFetchAppLimits,
  adminFetchTeams,
  adminFetchTradingAccounts,
  adminListUserPlans,
  adminListUsers,
  adminPlatformStats,
  adminSetUserLimits,
  adminSetUserPlan,
} from '../api/admin';
import { useDialog } from '../context/DialogContext';
import {
  ADMIN_COPY,
  DELETE_FAILED,
  adminNavCounts,
  adminOverviewTiles,
  adminSearchQuery,
  deleteAccountPrompt,
  deleteTeamPrompt,
  deleteUserPrompt,
  filterAdminAccounts,
  filterAdminTeams,
  filterAdminUsers,
  indexById,
  isSearchableSection,
  limitOverrideCount,
} from '../lib/adminView';

/**
 * Everything the admin console lists: platform stats, users, trading accounts, teams and the
 * default limits, loaded together. Teams and limits may be missing (their migrations), which
 * is not an error. Each delete confirms first (useDialog), reloads on success, alerts on failure,
 * and resolves true only when the row was deleted.
 */
export function useAdminData() {
  const { alert, confirm } = useDialog();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [teams, setTeams] = useState([]);
  const [appLimits, setAppLimits] = useState(null);
  const [planByUser, setPlanByUser] = useState({});
  const [busyId, setBusyId] = useState(null);

  // Two quick deletes start two reloads; only the latest one's result is applied.
  const reloadSeq = useRef(0);
  const reload = useCallback(async () => {
    const seq = ++reloadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const [statsData, usersData, accountsData, teamsData, limitsData, plansData] = await Promise.all([
        adminPlatformStats(),
        adminListUsers(),
        adminFetchTradingAccounts(),
        adminFetchTeams().catch(() => []),
        adminFetchAppLimits().catch(() => null),
        adminListUserPlans().catch(() => []),
      ]);
      if (seq !== reloadSeq.current) return;
      setStats(statsData);
      setUsers(usersData || []);
      setAccounts(accountsData || []);
      setTeams(teamsData || []);
      setAppLimits(limitsData);
      setPlanByUser(Object.fromEntries((plansData || []).map((r) => [r.user_id, r.plan_key])));
    } catch (e) {
      if (seq === reloadSeq.current) setError(e?.message || ADMIN_COPY.loadError);
    } finally {
      if (seq === reloadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const userById = useMemo(() => indexById(users), [users]);

  async function runDelete(row, prompt, fallback, remove) {
    const ok = await confirm(prompt);
    if (!ok) return false;
    setBusyId(row.id);
    try {
      await remove(row.id);
      await reload();
      return true;
    } catch (e) {
      await alert({ title: 'Error', message: e?.message || fallback });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function saveUserLimits(userId, next) {
    await adminSetUserLimits(userId, next);
    await reload();
  }

  async function setUserPlan(user, planKey) {
    setBusyId(user.id);
    try {
      await adminSetUserPlan(user.id, planKey);
      setPlanByUser((prev) => ({ ...prev, [user.id]: planKey }));
    } catch (e) {
      await alert({ title: 'Error', message: e?.message || 'Could not change the plan.' });
    } finally {
      setBusyId(null);
    }
  }

  return {
    loading,
    error,
    planByUser,
    setUserPlan,
    stats,
    users,
    accounts,
    teams,
    appLimits,
    setAppLimits,
    userById,
    busyId,
    reload,
    navCounts: adminNavCounts({ users, teams, accounts }),
    overrideCount: limitOverrideCount(users),
    overviewTiles: adminOverviewTiles({ stats, accounts, teams }),
    deleteUser: (user) => runDelete(user, deleteUserPrompt(user), DELETE_FAILED.user, adminDeleteUser),
    deleteAccount: (account) => runDelete(account, deleteAccountPrompt(account), DELETE_FAILED.account, adminDeleteTradingAccount),
    deleteTeam: (team) => runDelete(team, deleteTeamPrompt(team), DELETE_FAILED.team, adminDeleteTeam),
    saveUserLimits,
  };
}

/** The search box of the current section (cleared when the section changes) and the filtered lists. */
export function useAdminSearch({ section, users, accounts, teams, userById }) {
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSearch('');
  }, [section]);

  const q = adminSearchQuery(search);
  const filteredUsers = useMemo(() => filterAdminUsers(users, q), [users, q]);
  const filteredAccounts = useMemo(() => filterAdminAccounts(accounts, q, userById), [accounts, q, userById]);
  const filteredTeams = useMemo(() => filterAdminTeams(teams, q, userById), [teams, q, userById]);

  return {
    search,
    setSearch,
    searchable: isSearchableSection(section),
    users: filteredUsers,
    accounts: filteredAccounts,
    teams: filteredTeams,
  };
}
