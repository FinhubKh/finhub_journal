import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchMyTeam, fetchTeamsLeaderboard, leaveTeam as apiLeaveTeam, updateTeamAccount } from '../api/teams';
import { useAuth } from '../context/AuthContext';
import { getCachedPublicLeaderboard } from '../lib/leaderboardCache';
import { rankLeaderboard } from '../lib/leaderboardView';

/**
 * Leaderboard data shared by classic LeaderboardPage and the v2 Leaderboard.
 * mode: 'global' | 'siac' | 'teams'. Only the latest load may update state, so switching
 * modes quickly can't show an older mode's data. `onError(message)` reports action failures.
 */
export function useLeaderboard({ onError } = {}) {
  const { isAuthenticated } = useAuth();
  const [mode, setMode] = useState('global');
  const [sort, setSort] = useState('pnl');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [globalPayload, setGlobalPayload] = useState(null);
  const [teams, setTeams] = useState([]);
  const [userTeam, setUserTeam] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const seqRef = useRef(0);
  // Callers pass an inline onError; a ref keeps the action callbacks stable across renders.
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const siacMode = mode === 'siac';
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const loadGlobal = useCallback(async (eligibleOnly) => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await getCachedPublicLeaderboard({ limit: 50, minTrades: 5, eligibleOnly });
      if (seq === seqRef.current) setGlobalPayload(data);
    } catch (e) {
      if (seq === seqRef.current) setError(e?.message || 'Could not load global leaderboard.');
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, []);

  const loadTeams = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [teamsData, myTeamData] = await Promise.all([
        fetchTeamsLeaderboard({ limit: 50 }),
        isAuthenticated ? fetchMyTeam().catch(() => null) : Promise.resolve(null),
      ]);
      if (seq !== seqRef.current) return;
      setTeams(teamsData?.entries || []);
      setUserTeam(myTeamData);
    } catch (e) {
      if (seq === seqRef.current) setError(e?.message || 'Could not load teams leaderboard.');
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (mode === 'teams') loadTeams();
    else loadGlobal(siacMode);
  }, [mode, siacMode, loadGlobal, loadTeams]);

  // Refresh teams after an action only while Team mode is still on screen: otherwise the reload
  // would take the newest sequence number and drop the Global/SIAC load the user switched to.
  // Re-entering Team mode refetches anyway.
  const reloadTeamsIfShown = useCallback(
    () => (modeRef.current === 'teams' ? loadTeams() : undefined),
    [loadTeams],
  );

  const entries = useMemo(
    () => rankLeaderboard(globalPayload?.entries, { sort, siacOnly: siacMode }),
    [globalPayload, sort, siacMode],
  );

  /** Leaves the current team (no confirm). Resolves true on success. */
  const leaveTeam = useCallback(async () => {
    setLeaving(true);
    try {
      await apiLeaveTeam();
      await reloadTeamsIfShown();
      return true;
    } catch (e) {
      await onErrorRef.current?.(e?.message || 'Could not leave team.');
      return false;
    } finally {
      setLeaving(false);
    }
  }, [reloadTeamsIfShown]);

  /** Switches which published account represents the user in their team. */
  const changeTeamAccount = useCallback(async (accountId) => {
    try {
      await updateTeamAccount(accountId);
      await reloadTeamsIfShown();
    } catch (err) {
      await onErrorRef.current?.(err?.message || 'Could not update account.');
    }
  }, [reloadTeamsIfShown]);

  return {
    mode,
    setMode,
    sort,
    setSort,
    siacMode,
    loading,
    error,
    entries,
    teams,
    userTeam,
    leaving,
    leaveTeam,
    changeTeamAccount,
    reloadTeams: reloadTeamsIfShown,
  };
}
