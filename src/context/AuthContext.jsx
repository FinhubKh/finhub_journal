import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  getSession, subscribeAuth, restoreSessionAndRefresh, signIn as apiSignIn, signUp as apiSignUp,
  signOut as apiSignOut, setSessionFromTokens, updateUserDisplayName, requestPasswordReset,
  signInWithGoogle as apiSignInWithGoogle, isConfigured,
  ensureFreshSession, updatePassword as apiUpdatePassword,
} from '../api/auth';
import { fetchMyProfile } from '../api/profile';
import { BAD_LINK_NOTICE, authCallbackFromUrl, sessionTokensFromHash } from '../lib/authHash';

const AuthContext = createContext(null);

/** Handles the auth callback in the URL once per page load; resolves to a notice or null. */
async function startSession() {
  // Only password-recovery / invite callbacks may establish a session from the URL hash.
  const hashSession = sessionTokensFromHash(window.location.hash);
  let notice = null;
  if (hashSession) {
    try {
      await setSessionFromTokens(hashSession.accessToken, hashSession.refreshToken, { passwordSetup: hashSession.type });
      history.replaceState(null, '', window.location.pathname);
      return null;
    } catch (e) {
      console.error('Token restore failed:', e);
      history.replaceState(null, '', '/login');
      notice = BAD_LINK_NOTICE;
    }
  } else {
    const callback = authCallbackFromUrl(window.location);
    if (callback) {
      history.replaceState(null, '', callback.url);
      notice = callback.notice;
    }
  }
  const restored = await restoreSessionAndRefresh();
  return restored ? null : notice;
}

let startPromise = null;

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getSession());
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState(null);

  useEffect(() => subscribeAuth(() => setSession(getSession())), []);

  useEffect(() => {
    if (!session?.user?.id) {
      setProfile(null);
      setProfileLoading(false);
      return undefined;
    }
    let cancelled = false;
    // Drop any previous user's profile immediately so GuestRoute cannot redirect
    // with a stale isAdmin=false before the fetch effect flips profileLoading.
    setProfile(null);
    setProfileLoading(true);
    fetchMyProfile()
      .then((p) => { if (!cancelled) setProfile(p); })
      .catch(() => { if (!cancelled) setProfile({ id: session.user.id, role: 'user' }); })
      .finally(() => { if (!cancelled) setProfileLoading(false); });
    return () => { cancelled = true; };
  }, [session?.user?.id, session?.access_token]);

  useEffect(() => {
    startPromise ||= startSession();
    startPromise.then((notice) => {
      setSession(getSession());
      setAuthNotice(notice);
      setReady(true);
    });
  }, []);

  // Quietly renew access tokens while the tab stays open.
  useEffect(() => {
    if (!session?.refresh_token) return undefined;
    const id = window.setInterval(() => {
      ensureFreshSession().catch(() => {});
    }, 4 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [session?.refresh_token]);

  const signIn = useCallback((email, pass, remember, turnstileToken) => apiSignIn(email, pass, remember, turnstileToken), []);
  const signUp = useCallback((email, pass, displayName, turnstileToken) => apiSignUp(email, pass, displayName, turnstileToken), []);
  const signOut = useCallback(() => apiSignOut(), []);
  const setDisplayName = useCallback((name) => updateUserDisplayName(name), []);
  const resetPassword = useCallback((email, turnstileToken) => requestPasswordReset(email, turnstileToken), []);
  const updatePassword = useCallback((password) => apiUpdatePassword(password), []);
  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);
  const signInWithGoogle = useCallback(() => apiSignInWithGoogle('/login'), []);

  const value = {
    session,
    user: session?.user || null,
    profile,
    isAdmin: profile?.role === 'admin',
    profileLoading,
    isAuthenticated: !!session,
    ready,
    configured: isConfigured(),
    signIn, signUp, signOut, setDisplayName, resetPassword, signInWithGoogle,
    passwordSetup: session?.password_setup || null,
    authNotice, clearAuthNotice, updatePassword,
    refreshProfile: async () => {
      const p = await fetchMyProfile();
      setProfile(p);
      return p;
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
