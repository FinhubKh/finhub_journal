import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { fetchSteps, fetchTradingAccounts, fetchJournalBundle, fetchJournalVersion } from '../api';
import { DEFAULT_LIMITS, fetchMyLimits } from '../api/limits';
import {
  resolveTradeAccount,
  buildAccountLookups,
} from '../lib/accounts';
import { storageGet, storageRemove, storageSet } from '../lib/storage';
import { useAuth } from './AuthContext';

const AppDataContext = createContext(null);

const VIEW_KEY = 'nxuu_view_mode';
const ACCOUNT_KEY = 'nxuu_active_account_id';
// The bridge auto-syncs trades server-side; re-pull when the tab is visible again
// (throttled) and periodically while it stays open.
const BACKGROUND_REFRESH_MIN_MS = 60_000;
const BACKGROUND_REFRESH_INTERVAL_MS = 5 * 60_000;
/** Coalesce focus + visibilitychange into one soft refresh. */
const BACKGROUND_REFRESH_DEBOUNCE_MS = 400;

const EMPTY_JOURNAL = {
  stats: null,
  daily: [],
  breakdown: { symbol: [], session: [], direction: [], outcome: [] },
  accounts: [],
};

function readViewMode() {
  const v = storageGet('local', VIEW_KEY);
  return v === 'account' ? 'account' : 'portfolio';
}

function readActiveAccountId() {
  return storageGet('local', ACCOUNT_KEY) || '';
}

function normalizeStats(stats) {
  if (!stats) return null;
  return {
    ...stats,
    total: Number(stats.total) || 0,
    wins: Number(stats.wins) || 0,
    losses: Number(stats.losses) || 0,
    totalPnl: Number(stats.totalPnl) || 0,
    wr: Number(stats.wr) || 0,
    avgWin: Number(stats.avgWin) || 0,
    avgLoss: Number(stats.avgLoss) || 0,
    avgR: Number(stats.avgR) || 0,
    expectancy: Number(stats.expectancy) || 0,
    bestStreak: Number(stats.bestStreak) || 0,
    worstStreak: Number(stats.worstStreak) || 0,
    maxDD: Number(stats.maxDD) || 0,
    deposits: Number(stats.deposits) || 0,
    withdrawals: Number(stats.withdrawals) || 0,
    netCashflow: Number(stats.netCashflow) || 0,
    balance: stats.balance == null ? null : Number(stats.balance),
  };
}

export function AppDataProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [userSteps, setUserSteps] = useState([]);
  const [tradingAccounts, setTradingAccounts] = useState([]);
  const [limits, setLimits] = useState(DEFAULT_LIMITS);
  const [journal, setJournal] = useState(EMPTY_JOURNAL);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState(null);
  const [viewMode, setViewModeState] = useState(readViewMode);
  const [activeAccountId, setActiveAccountIdState] = useState(readActiveAccountId);
  const [tradesEpoch, setTradesEpoch] = useState(0);
  const aliveRef = useRef(true);
  const initialDoneRef = useRef(false);
  const lastJournalAtRef = useRef(0);
  /** Journal fingerprint the current bundle was loaded at, per scope (see fetchJournalVersion). */
  const journalVersionRef = useRef({ scope: null, version: null });

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const scopedAccountId = viewMode === 'account' && activeAccountId ? activeAccountId : null;

  /**
   * Load the journal bundle. With ifChanged, first ask the server for the journal's fingerprint
   * and skip the download when it matches what is on screen.
   * @returns {Promise<'changed' | 'unchanged' | 'unknown'>} 'unknown' when no fingerprint is available.
   */
  const refreshJournal = useCallback(async ({ ifChanged = false } = {}) => {
    const scope = scopedAccountId || '';
    let version = null;
    if (ifChanged) {
      version = await fetchJournalVersion(scopedAccountId);
      if (!aliveRef.current) return 'unchanged';
      const seen = journalVersionRef.current;
      if (version && seen.scope === scope && seen.version === version) {
        lastJournalAtRef.current = Date.now();
        return 'unchanged';
      }
    }
    try {
      const data = await fetchJournalBundle(scopedAccountId);
      if (!aliveRef.current) return 'unchanged';
      setJournal({
        stats: normalizeStats(data?.stats),
        daily: Array.isArray(data?.daily) ? data.daily : [],
        breakdown: {
          symbol: Array.isArray(data?.breakdown?.symbol) ? data.breakdown.symbol : [],
          session: Array.isArray(data?.breakdown?.session) ? data.breakdown.session : [],
          direction: Array.isArray(data?.breakdown?.direction) ? data.breakdown.direction : [],
          outcome: Array.isArray(data?.breakdown?.outcome) ? data.breakdown.outcome : [],
        },
        accounts: Array.isArray(data?.accounts) ? data.accounts : [],
      });
      // Read before the bundle, so a write in between only causes one extra reload later.
      journalVersionRef.current = { scope, version };
      lastJournalAtRef.current = Date.now();
      setDataError(null);
      return version ? 'changed' : 'unknown';
    } catch (e) {
      console.error(e);
      if (!aliveRef.current) return 'unchanged';
      setDataError(e?.message || 'Could not load journal stats.');
      return 'unchanged';
    }
  }, [scopedAccountId]);

  const refreshTrades = useCallback(async () => {
    // Trade lists (keyed on tradesEpoch) reload alongside the bundle instead of after it.
    if (aliveRef.current) setTradesEpoch((n) => n + 1);
    await refreshJournal();
  }, [refreshJournal]);

  const refreshSteps = useCallback(async () => {
    try {
      const steps = await fetchSteps();
      if (!aliveRef.current) return;
      setUserSteps(steps);
    } catch {
      if (!aliveRef.current) return;
      setUserSteps([]);
    }
  }, []);

  const refreshTradingAccounts = useCallback(async () => {
    try {
      const accounts = await fetchTradingAccounts();
      if (!aliveRef.current) return;
      setTradingAccounts(accounts);
    } catch (e) {
      console.error(e);
      if (!aliveRef.current) return;
      setTradingAccounts([]);
      setDataError(e?.message || 'Could not load accounts.');
    }
  }, []);

  const refreshLimits = useCallback(async () => {
    try {
      const next = await fetchMyLimits();
      if (!aliveRef.current) return;
      setLimits(next);
    } catch {
      // Keep fallback defaults; the DB trigger still enforces the real cap.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isAuthenticated) {
        initialDoneRef.current = false;
        if (!cancelled && aliveRef.current) {
          setUserSteps([]);
          setTradingAccounts([]);
          setLimits(DEFAULT_LIMITS);
          setJournal(EMPTY_JOURNAL);
          setViewModeState('portfolio');
          setActiveAccountIdState('');
          storageRemove('local', VIEW_KEY);
          storageRemove('local', ACCOUNT_KEY);
          setDataError(null);
          setDataLoading(false);
        }
        return;
      }

      const firstLoad = !initialDoneRef.current;
      if (firstLoad && aliveRef.current) setDataLoading(true);
      try {
        const jobs = [refreshJournal()];
        if (firstLoad) jobs.push(refreshTradingAccounts(), refreshLimits());
        await Promise.all(jobs);
        initialDoneRef.current = true;
      } finally {
        if (!cancelled && aliveRef.current) setDataLoading(false);
      }

      if (cancelled || !aliveRef.current) return;
      if (firstLoad) void refreshSteps();
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, refreshJournal, refreshSteps, refreshTradingAccounts, refreshLimits]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let debounceTimer = 0;

    function isStaleVisible() {
      return (
        document.visibilityState === 'visible'
        && initialDoneRef.current
        && Date.now() - lastJournalAtRef.current >= BACKGROUND_REFRESH_MIN_MS
      );
    }

    // Tab focus / visibility and the periodic tick first ask whether anything changed
    // (one tiny RPC) and skip the bundle when not. When it did change, lists refetch too
    // (tradesEpoch). Without a fingerprint (older database), focus refreshes the overview
    // stats only and the periodic tick does the full refresh, as before.
    function softRefreshIfStale() {
      if (!isStaleVisible()) return;
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(async () => {
        if (!isStaleVisible()) return;
        const outcome = await refreshJournal({ ifChanged: true });
        if (outcome === 'changed' && aliveRef.current) setTradesEpoch((n) => n + 1);
      }, BACKGROUND_REFRESH_DEBOUNCE_MS);
    }

    async function hardRefreshIfStale() {
      if (!isStaleVisible()) return;
      const outcome = await refreshJournal({ ifChanged: true });
      if (outcome !== 'unchanged' && aliveRef.current) setTradesEpoch((n) => n + 1);
    }

    const timer = window.setInterval(hardRefreshIfStale, BACKGROUND_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', softRefreshIfStale);
    window.addEventListener('focus', softRefreshIfStale);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', softRefreshIfStale);
      window.removeEventListener('focus', softRefreshIfStale);
    };
  }, [isAuthenticated, refreshJournal]);

  const setViewMode = useCallback((mode) => {
    setViewModeState(mode);
    storageSet('local', VIEW_KEY, mode);
    if (mode === 'portfolio') {
      setActiveAccountIdState('');
      storageRemove('local', ACCOUNT_KEY);
    }
  }, []);

  const setActiveAccountId = useCallback((id) => {
    if (!id) {
      setViewMode('portfolio');
      return;
    }
    setActiveAccountIdState(id);
    setViewModeState('account');
    storageSet('local', VIEW_KEY, 'account');
    storageSet('local', ACCOUNT_KEY, id);
  }, [setViewMode]);

  const activeAccount = useMemo(
    () => tradingAccounts.find((a) => a.id === activeAccountId) || null,
    [tradingAccounts, activeAccountId],
  );

  useEffect(() => {
    if (viewMode === 'account' && activeAccountId && !activeAccount) {
      setViewMode('portfolio');
    }
  }, [viewMode, activeAccountId, activeAccount, setViewMode]);

  const accounts = useMemo(
    () => tradingAccounts.map((a) => a.name).sort(),
    [tradingAccounts],
  );

  const lookups = useMemo(() => buildAccountLookups(tradingAccounts), [tradingAccounts]);

  const value = useMemo(() => ({
    journalStats: journal.stats,
    journalDaily: journal.daily,
    journalBreakdown: journal.breakdown,
    journalAccounts: journal.accounts,
    tradesEpoch,
    tradingAccounts,
    limits,
    dataLoading,
    dataError,
    viewMode,
    activeAccountId,
    activeAccount,
    accounts,
    lookups,
    resolveTradeAccount: (trade) => resolveTradeAccount(trade, lookups),
    setViewMode,
    setActiveAccountId,
    userSteps,
    refreshTrades,
    refreshSteps,
    refreshTradingAccounts,
    refreshLimits,
    setActiveAccountByName: (name) => {
      if (!name) {
        setViewMode('portfolio');
        return;
      }
      const match = tradingAccounts.find(
        (a) => a.name === name || a.slug === name.toLowerCase(),
      );
      if (match) setActiveAccountId(match.id);
    },
  }), [
    journal,
    tradesEpoch,
    tradingAccounts,
    limits,
    dataLoading,
    dataError,
    viewMode,
    activeAccountId,
    activeAccount,
    accounts,
    lookups,
    setViewMode,
    setActiveAccountId,
    userSteps,
    refreshTrades,
    refreshSteps,
    refreshTradingAccounts,
    refreshLimits,
  ]);

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}

/** Like useAppData, but null outside AppDataProvider (public pages). */
export function useOptionalAppData() {
  return useContext(AppDataContext);
}
